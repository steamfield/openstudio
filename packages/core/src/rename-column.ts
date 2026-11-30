/**
 * Renaming a source column everywhere a project names it, so a rename is one change the chart,
 * the recipe, the column metadata and the published policy all follow. `data.renameColumn` checks
 * the new heading and calls this.
 */

import type { DataRow, TableSpec } from '@opendata-ai/openchart-core';
import { prepareProject, type StudioProject } from './project';
import { isPlainObject } from './project-format/fields';
import type { ColumnMeta, PublishedDataPolicy } from './project-format/types';
import type { FilterCondition, RecipeStep } from './recipe/types';
import type { SupportedSpec } from './spec-kind';

/** The old and new heading of the column being renamed. */
interface Rename {
  from: string;
  to: string;
}

/** Spec keys whose text value names a data column, wherever they sit in the spec. */
const FIELD_REFERENCE_KEYS: ReadonlySet<string> = new Set([
  'field',
  'labelField',
  'valueField',
  'colorByField',
  'valuesField',
]);

/** `name`, or the new heading when `name` is the renamed column. */
function renamed(name: string, { from, to }: Rename): string {
  return name === from ? to : name;
}

/** The record with the renamed column's key changed in place, keeping every key's order. */
function withRenamedKey<T>(record: Record<string, T>, rename: Rename): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [renamed(key, rename), value]),
  );
}

/** Every field reference in `value` renamed; rows under a `data` key are values and stay as they are. */
function renamedReferences(value: unknown, rename: Rename): unknown {
  if (Array.isArray(value)) return value.map((item) => renamedReferences(item, rename));
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (key === 'data') return [key, child];
      if (key === 'fold' && Array.isArray(child))
        return [
          key,
          child.map((field) => (typeof field === 'string' ? renamed(field, rename) : field)),
        ];
      if (FIELD_REFERENCE_KEYS.has(key) && typeof child === 'string')
        return [key, renamed(child, rename)];
      return [key, renamedReferences(child, rename)];
    }),
  );
}

/** A table's column list with the renamed column's key changed; authored labels are kept. */
function renamedTableColumns(columns: TableSpec['columns'], rename: Rename): TableSpec['columns'] {
  return columns.map((column) => ({ ...column, key: renamed(column.key, rename) }));
}

/** The spec's encodings, field metadata, rows and, for a table, its columns, row key and sort. */
function renamedSpec(spec: SupportedSpec, rename: Rename): SupportedSpec {
  const next = {
    ...(renamedReferences(spec, rename) as SupportedSpec),
    data: spec.data.map((row) => withRenamedKey(row, rename)),
  };
  if (spec.fields) next.fields = withRenamedKey(spec.fields, rename);
  if (!('type' in next) || next.type !== 'table') return next;
  const table = next as TableSpec;
  return {
    ...table,
    columns: renamedTableColumns(table.columns, rename),
    ...(table.rowKey !== undefined && { rowKey: renamed(table.rowKey, rename) }),
    ...(table.sort && { sort: { ...table.sort, column: renamed(table.sort.column, rename) } }),
  };
}

/**
 * The condition with its column renamed and, when it tests a stack key in `keys` (whose values
 * are the folded columns' names), the renamed column inside its `value` or `values`.
 */
function renamedCondition(
  condition: FilterCondition,
  rename: Rename,
  keys: ReadonlySet<string>,
): FilterCondition {
  const column = renamed(condition.column, rename);
  if (!keys.has(condition.column)) return { ...condition, column };
  if (condition.op === 'oneOf')
    return {
      ...condition,
      column,
      values: condition.values.map((value) => renamed(value, rename)),
    };
  if ('value' in condition)
    return { ...condition, column, value: renamed(condition.value, rename) };
  return { ...condition, column };
}

/**
 * The step with every column it reads renamed. A stack's key and value name columns it writes,
 * not source columns, so only its folded `columns` change; a filter on a stack's key in `keys`
 * also renames the column inside the values it tests.
 */
function renamedStep(step: RecipeStep, rename: Rename, keys: ReadonlySet<string>): RecipeStep {
  switch (step.kind) {
    case 'filter':
      return {
        ...step,
        conditions: step.conditions.map((condition) => renamedCondition(condition, rename, keys)),
      };
    case 'summarize':
      return {
        ...step,
        groupby: step.groupby.map((column) => renamed(column, rename)),
        field: renamed(step.field, rename),
      };
    case 'sort':
      return {
        ...step,
        by: step.by.map((key) => ({ ...key, column: renamed(key.column, rename) })),
      };
    case 'stack':
      return { ...step, columns: step.columns.map((column) => renamed(column, rename)) };
  }
}

/**
 * The recipe with the column renamed in every step. A stack that folds the column makes its key
 * a place the old heading appears as a value, so the filters after it are renamed there too.
 */
function renamedRecipe(recipe: readonly RecipeStep[], rename: Rename): RecipeStep[] {
  const keys = new Set<string>();
  return recipe.map((step) => {
    const next = renamedStep(step, rename, keys);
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
  return { ...withRenamedKey(columns ?? {}, rename), [rename.to]: entry };
}

/** The published policy with the renamed column in its lists. */
function renamedPolicy(policy: PublishedDataPolicy, rename: Rename): PublishedDataPolicy {
  const columns =
    policy.columns === 'chart'
      ? policy.columns
      : policy.columns.map((column) => renamed(column, rename));
  const getTheData = policy.getTheData?.map((column) => renamed(column, rename));
  return { ...policy, columns, ...(getTheData && { getTheData }) };
}

/**
 * The project with column `from` called `to` in every place that names it: the source rows,
 * `sourceFields`, `sourceColumns`, `sourceKey`, `columns` (keeping `importedAs`), every recipe
 * step, the chart's encodings and table columns, and the published policy. The chart is
 * prepared again from the renamed recipe. Checking that `to` is a valid, free heading is the
 * caller's job.
 * @throws {ProjectFormatError} When the renamed recipe or chart does not prepare.
 */
export function renameColumn(project: StudioProject, from: string, to: string): StudioProject {
  if (from === to) return project;
  const rename: Rename = { from, to };
  const { sourceFields, sourceColumns, sourceKey, published } = project;
  const next: StudioProject = {
    ...project,
    source: project.source.map((row: DataRow) => withRenamedKey(row, rename)),
    columns: renamedColumnMeta(project.columns, rename),
    spec: renamedSpec(project.spec, rename),
    ...(sourceFields && { sourceFields: withRenamedKey(sourceFields, rename) }),
    ...(sourceColumns && { sourceColumns: renamedTableColumns(sourceColumns, rename) }),
    ...(sourceKey !== undefined && { sourceKey: renamed(sourceKey, rename) }),
    ...(published && { published: renamedPolicy(published, rename) }),
  };
  const recipe = renamedRecipe(project.recipe, rename);
  return prepareProject({ ...next, recipe }, recipe);
}
