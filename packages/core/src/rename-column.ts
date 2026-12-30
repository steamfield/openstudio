/**
 * Renaming a source column everywhere a project names it, so a rename is one change the chart,
 * the recipe, the column metadata and the published policy all follow. `data.renameColumn` checks
 * the new heading and calls this.
 */

import type { DataRow, SequencePoint, SequenceSpec, TableSpec } from '@opendata-ai/openchart-core';
import { pointsShareMapRows } from './geography/predicates';
import type { GeographyMatch, GeographyRef } from './geography/types';
import { prepareSpec } from './prepare-spec';
import type { StudioProject } from './project';
import { isPlainObject } from './project-format/fields';
import type { ColumnMeta, PublishedDataPolicy, StoredTableColumn } from './project-format/types';
import { kindOf } from './recipe/kinds';
import { type Rename, renamedName } from './recipe/kinds/types';
import type { RecipeStep } from './recipe/types';
import { mapOf, type SupportedSpec } from './spec-kind';

/** Spec keys whose text value names a data column, wherever they sit in the spec. */
const FIELD_REFERENCE_KEYS: ReadonlySet<string> = new Set([
  'field',
  'labelField',
  'valueField',
  'colorByField',
  'valuesField',
]);

/** The record with the renamed column's key changed in place, keeping every key's order. */
function withRenamedKey<T>(record: Record<string, T>, rename: Rename): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [renamedName(key, rename), value]),
  );
}

/** Every field reference in `value` renamed; rows under a `data` key are values and stay as they are. */
function renamedReferences(value: unknown, rename: Rename, parent?: string): unknown {
  if (Array.isArray(value)) return value.map((item) => renamedReferences(item, rename, parent));
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (key === 'data') return [key, child];
      const sampled = parent === 'downsample' && (key === 'x' || key === 'y');
      if ((key === 'fold' || key === 'groupby' || sampled) && Array.isArray(child))
        return [
          key,
          child.map((field) => (typeof field === 'string' ? renamedName(field, rename) : field)),
        ];
      const input =
        sampled ||
        (parent === 'calculate' && key === 'field2') ||
        (parent === 'transform' && key === 'density');
      if ((input || FIELD_REFERENCE_KEYS.has(key)) && typeof child === 'string')
        return [key, renamedName(child, rename)];
      return [key, renamedReferences(child, rename, key)];
    }),
  );
}

/** A default label follows the key, even while a column is hidden. Keep a custom label as written. */
function renamedTableSettings(
  key: string,
  settings: StoredTableColumn,
  rename: Rename,
): StoredTableColumn {
  const next = renamedReferences(settings, rename) as StoredTableColumn;
  return settings.label === key ? { ...next, label: renamedName(key, rename) } : next;
}

function renamedTableColumns(columns: TableSpec['columns'], rename: Rename): TableSpec['columns'] {
  return columns.map(({ key, ...settings }) => ({
    key: renamedName(key, rename),
    ...renamedTableSettings(key, settings, rename),
  }));
}

/** The spec's encodings, field metadata, rows and, for a table, its columns, row key and sort. */
function renamedSpec(spec: SupportedSpec, rename: Rename): SupportedSpec {
  const next = {
    ...(renamedReferences(spec, rename) as SupportedSpec),
    data: spec.data.map((row) => withRenamedKey(row, rename)),
  };
  if (spec.fields) next.fields = withRenamedKey(spec.fields, rename);
  const map = mapOf(next);
  // Points that draw the map's rows take the renamed rows too, so they still equal the map's.
  if (map?.points && pointsShareMapRows(spec))
    return { ...map, points: { ...map.points, data: map.data } };
  if (!('type' in next) || next.type !== 'table') return next;
  const table = next as TableSpec;
  return {
    ...table,
    columns: renamedTableColumns(table.columns, rename),
    ...(table.rowKey !== undefined && { rowKey: renamedName(table.rowKey, rename) }),
    ...(table.sort && { sort: { ...table.sort, column: renamedName(table.sort.column, rename) } }),
  };
}

/**
 * The recipe with the column renamed in every step. A stack that folds the column makes its key
 * a place the old heading appears as a value, so the filters after it are renamed there too.
 */
function renamedRecipe(
  recipe: readonly RecipeStep[],
  rename: Rename,
  source: DataRow[],
): RecipeStep[] {
  const keys = new Set<string>();
  return recipe.map((step) => {
    const next = kindOf(step).renamed(step, rename, { source, stackKeys: keys });
    if (step.kind === 'stack' && step.columns.includes(rename.from)) keys.add(step.key);
    return next;
  });
}

/**
 * The column metadata under the new heading. `importedAs` is kept, or set to the old heading
 * when the column had none, so a replace with the old heading still finds the column.
 */
function renamedColumnMeta(
  columns: Record<string, ColumnMeta> | undefined,
  rename: Rename,
): Record<string, ColumnMeta> {
  const meta = columns?.[rename.from];
  const entry: ColumnMeta = { ...meta, importedAs: meta?.importedAs ?? rename.from };
  return Object.fromEntries(
    Object.entries({ ...columns, [rename.from]: entry })
      .filter(([key]) => key !== rename.to)
      .map(([key, value]) => [
        renamedName(key, rename),
        value.tableColumn
          ? { ...value, tableColumn: renamedTableSettings(key, value.tableColumn, rename) }
          : value,
      ]),
  );
}

/** Fold and stack keys carry column names as values. Other equality values are literal data. */
function renamedSequence(
  project: StudioProject,
  sequence: SequenceSpec,
  rename: Rename,
): SequenceSpec {
  const keys = new Set<string>();
  for (const step of project.recipe)
    if (step.kind === 'stack' && step.columns.includes(rename.from)) keys.add(step.key);
  if (!('type' in project.spec)) {
    for (const transform of project.spec.transform ?? [])
      if ('fold' in transform && transform.fold.includes(rename.from))
        keys.add(transform.as?.[0] ?? 'key');
  }
  const next = structuredClone(sequence);
  function update(predicate: SequencePoint) {
    if ('and' in predicate) {
      predicate.and.forEach(update);
      return;
    }
    if (keys.has(predicate.field)) {
      if ('equal' in predicate && predicate.equal === rename.from) predicate.equal = rename.to;
      if ('oneOf' in predicate)
        predicate.oneOf = predicate.oneOf.map((value) =>
          value === rename.from ? rename.to : value,
        );
    }
    predicate.field = renamedName(predicate.field, rename);
  }
  for (const view of [next.intro, ...next.steps])
    if (view?.spec?.transform) update(view.spec.transform[0].filter);
  for (const note of next.annotations ?? []) if ('point' in note) update(note.point);
  return next;
}

/** The published policy with the renamed column in its lists. */
export function renamedPolicy(
  policy: PublishedDataPolicy,
  rename: (name: string) => string,
): PublishedDataPolicy {
  const columns = policy.columns === 'chart' ? policy.columns : policy.columns.map(rename);
  const getTheData = policy.getTheData?.map(rename);
  return { ...policy, columns, ...(getTheData && { getTheData }) };
}

function renamedMatch(match: GeographyMatch, rename: Rename): GeographyMatch {
  return { ...match, columns: match.columns.map((column) => renamedName(column, rename)) };
}

/** The map's match settings with the renamed column among its place columns. */
function renamedGeography(geography: GeographyRef, rename: Rename): GeographyRef {
  if (!geography.match) return geography;
  return { ...geography, match: renamedMatch(geography.match, rename) };
}

/** What a table or a control has put away, under the new heading, so it still finds its column. */
function renamedSaved({ tableSettings, refineSettings }: StudioProject, rename: Rename) {
  const saved: Pick<StudioProject, 'tableSettings' | 'refineSettings'> = {};
  if (tableSettings) {
    const { axisTitles, geography, color } = tableSettings;
    saved.tableSettings = {
      ...tableSettings,
      ...(axisTitles && { axisTitles: withRenamedKey(axisTitles, rename) }),
      ...(geography && { geography: renamedGeography(geography, rename) }),
      ...(color && { color: { ...color, field: renamedName(color.field, rename) } }),
    };
  }
  if (refineSettings) {
    const { matches, ...controls } = refineSettings;
    saved.refineSettings = {
      ...(renamedReferences(controls, rename) as typeof controls),
      ...(matches && {
        matches: Object.fromEntries(
          Object.entries(matches).map(([id, match]) => [id, renamedMatch(match, rename)]),
        ),
      }),
    };
  }
  return saved;
}

/**
 * The project with column `from` called `to` in every place that names it: the source rows,
 * `sourceFields`, `sourceColumns`, `sourceKey`, `columns` (keeping `importedAs`), every recipe
 * step, the chart's encodings and table columns, a map's place columns, the settings a
 * table or a control has put away, and the published policy. The chart is
 * prepared again from the renamed recipe. Checking that `to` is a valid, free heading is the
 * caller's job.
 * @throws {ProjectFormatError} When the renamed recipe or chart does not prepare.
 */
export function renameColumn(project: StudioProject, from: string, to: string): StudioProject {
  if (from === to) return project;
  const rename: Rename = { from, to };
  const { sourceFields, sourceColumns, sourceKey, published, geography } = project;
  const next: StudioProject = {
    ...project,
    recipe: renamedRecipe(project.recipe, rename, project.source),
    source: project.source.map((row: DataRow) => withRenamedKey(row, rename)),
    columns: renamedColumnMeta(project.columns, rename),
    spec: renamedSpec(project.spec, rename),
    ...(project.sequence && { sequence: renamedSequence(project, project.sequence, rename) }),
    ...(sourceFields && { sourceFields: withRenamedKey(sourceFields, rename) }),
    ...(sourceColumns && { sourceColumns: renamedTableColumns(sourceColumns, rename) }),
    ...(sourceKey !== undefined && { sourceKey: renamedName(sourceKey, rename) }),
    ...(published && { published: renamedPolicy(published, (name) => renamedName(name, rename)) }),
    ...(geography && { geography: renamedGeography(geography, rename) }),
    ...renamedSaved(project, rename),
  };
  return { ...next, spec: prepareSpec(next, next.recipe) };
}
