/**
 * `data.setHeaderRow` and `data.transpose`: reading the source's cells as written again with the
 * first row as data or as the header, and with rows and columns swapped. Both rename every
 * column, so when the chart reads a column the new headings lack they pick its fields again the
 * way choosing its type in Chart type does, in the same undo step, with the notice
 * "The chart's fields were chosen again for the new headings." A recipe step cannot be picked
 * again, so a step on a vanished column refuses the change.
 */

import type { FieldMetadata } from '@opendata-ai/openchart-core';
import { autoAssign, profileColumns, readAssignment } from '../chart-types/assign';
import { keepHighlights } from '../chart-types/carry-over';
import { chartTypeDef } from '../chart-types/registry';
import { lostHighlights } from '../chart-types/switch-notice';
import { withUnitDefaults } from '../chart-types/unit-defaults';
import { encodingRows } from '../composition';
import { keyedOnRegions, regionKeyMatch } from '../geography/predicates';
import { REGION_KEY_FIELD } from '../geography/types';
import { DEFAULT_READING, dataColumns, rereadSource } from '../import/reading';
import type { ImportedData } from '../import/types';
import { prepareSpec } from '../prepare-spec';
import { prepareProject, type StudioProject, updateSpec } from '../project';
import type { ColumnMeta, SourceReading } from '../project-format/types';
import { isPercentFormat } from '../reading/numbers';
import { brokenSteps } from '../recipe/broken';
import { stepLabel } from '../recipe/labels';
import { chartColumns } from '../shipped-data';
import { chartOf, mapOf, tableOf } from '../spec-kind';
import { hasTotalSettings } from '../table/total-selection';
import { callInput, defineOperation, readBoolean, readObject } from './define';
import { readingDesign } from './source-design';
import {
  type AnyOperationDef,
  type NoticedProject,
  type OperationContext,
  OperationRefusedError,
} from './types';

/**
 * A `data.setHeaderRow` input. Labels: "Use the first row as the header", "Read the first row as
 * data". Refusals: on, with a first row that has empty or repeated values (the heading
 * sentence); a recipe step that reads a column the new headings lack (that step's sentence from
 * `data.deleteColumn`).
 */
export interface SetHeaderRowInput {
  on: boolean;
}

/**
 * A `data.transpose` input, which is empty. Label: "Swap rows and columns". Refusals: over 1,000
 * rows ("Swapping would make 4,800 columns. Studio swaps tables of up to 1,000 rows."); a first
 * column with empty or repeated values (the heading sentence); a recipe step on a column the new
 * headings lack.
 */
export type TransposeInput = Record<string, never>;

/** The most rows a swap takes, since each row becomes a column. */
const MAX_SWAPPED_ROWS = 1000;
const COUNT = new Intl.NumberFormat('en-US');
const FIELDS_CHOSEN_AGAIN = "The chart's fields were chosen again for the new headings.";

/**
 * Refuses a swap that would make more than 1,000 columns.
 * @throws {OperationRefusedError} "Swapping would make 1,001 columns. Studio swaps tables of up
 * to 1,000 rows."
 */
function checkSwapSize(project: StudioProject): void {
  const columns = project.source.length;
  if (columns > MAX_SWAPPED_ROWS)
    throw new OperationRefusedError(
      `Swapping would make ${COUNT.format(columns)} columns. Studio swaps tables of up to ${COUNT.format(MAX_SWAPPED_ROWS)} rows.`,
    );
}

/**
 * Refuses the first recipe step with a missing read or a taken derived output name.
 * @throws {OperationRefusedError} The Columns sentence for a step RFC 05's Columns owns, else
 * "year is used by the recipe step “Filtered: year = 2019”. Remove that step first."
 * A taken output says "Margin is now a source column" and names the step to remove.
 */
function checkSteps(project: StudioProject): void {
  const [broken] = brokenSteps(project.source, project.recipe);
  if (!broken) return;
  if (broken.taken.length) {
    const [name] = broken.taken;
    throw new OperationRefusedError(
      `${name} is now a source column, and the recipe step “${stepLabel(broken.step)}” writes it. Remove that step first.`,
    );
  }
  const [column] = broken.missing;
  if (broken.step.owner === 'columns')
    throw new OperationRefusedError(`${column} is a value in Columns. Remove it there first.`);
  throw new OperationRefusedError(
    `${column} is used by the recipe step “${stepLabel(broken.step)}”. Remove that step first.`,
  );
}

/**
 * Refuses a swap while a column is hidden, since the swap makes different columns and a hidden
 * flag would land on one it was not set for.
 * @throws {OperationRefusedError} "Show every hidden column before swapping rows and columns."
 */
function checkNoHiddenColumns(project: StudioProject): void {
  if (Object.values(project.columns ?? {}).some((meta) => meta.hidden === true))
    throw new OperationRefusedError('Show every hidden column before swapping rows and columns.');
}

/** The source fields of a fresh reading: each column's type, with percent columns marked. */
function readFields(imported: ImportedData): Record<string, FieldMetadata> {
  return Object.fromEntries([
    ...Object.entries(imported.fields).map(([key, type]): [string, FieldMetadata] => [
      key,
      isPercentFormat(imported.columns?.[key]?.format)
        ? { type, representation: 'percent' }
        : { type },
    ]),
    [imported.key, { type: 'text', role: 'identity' }],
  ]);
}

/**
 * The column metadata for the new headings: each takes its fresh format, and keeps the rest of
 * the entry (hidden, the heading it was imported as) of the column it stands for. A header
 * toggle keeps every column at its position, so an entry follows its position; a swap makes
 * different columns, so an entry follows its heading, and only when the swap keeps that heading.
 * Entries for headings that are gone are dropped, so reading back restores the old entries.
 */
function readColumns(
  project: StudioProject,
  imported: ImportedData,
  reading: SourceReading,
): Record<string, ColumnMeta> {
  const previous = readingOf(project);
  const samePositions = previous.transposed === reading.transposed;
  const oldHeadings = dataColumns(project);
  const newHeadings = Object.keys(imported.fields);
  return Object.fromEntries(
    Object.entries(imported.columns ?? {}).map(([heading, meta]) => {
      const origin = samePositions ? oldHeadings[newHeadings.indexOf(heading)] : heading;
      const { format: _previous, ...kept } = project.columns?.[origin ?? heading] ?? {};
      if (kept.tableColumn?.total !== undefined)
        kept.tableColumn = { ...kept.tableColumn, total: false };
      return [heading, { ...meta, ...kept }];
    }),
  );
}

/** `project` with the new source, readings and reading state; its spec is still the old one. */
function withSource(
  project: StudioProject,
  imported: ImportedData,
  reading: SourceReading,
): StudioProject {
  const { sourceReading: _previous, dataOrigin: _origin, ...rest } = project;
  const isDefault =
    reading.headerRow === DEFAULT_READING.headerRow &&
    reading.transposed === DEFAULT_READING.transposed;
  return {
    ...rest,
    source: imported.rows,
    sourceKey: imported.key,
    sourceFields: readFields(imported),
    columns: readColumns(project, imported, reading),
    ...(!isDefault && { sourceReading: reading }),
  };
}

/** The new source prepared through the recipe and shown as a table of every column. */
function preparedTable(project: StudioProject): StudioProject {
  const spec = { ...project.spec, data: project.source, fields: project.sourceFields };
  const table = {
    ...project,
    sourceColumns: undefined,
    spec: chartTypeDef('table')!.build(spec, {}),
  };
  return { ...table, spec: prepareSpec(table, table.recipe) };
}

/**
 * The columns the chart reads from the source: its encoded fields and a map's match columns, but
 * not a matched map's `Region id`, which preparing writes again from the match.
 */
function chartReads(project: StudioProject): string[] {
  const written = keyedOnRegions(project.spec) ? [REGION_KEY_FIELD] : [];
  return [...chartColumns(project.spec), ...(regionKeyMatch(project)?.columns ?? [])].filter(
    (column) => !written.includes(column),
  );
}

/**
 * The project prepared again for its new headings: as it is when the chart still finds every
 * column it reads, else with the chart's fields picked again for its type from the new columns.
 * A map is never picked again, since its build needs the loaded boundaries.
 * @throws {OperationRefusedError} When a map or custom chart loses a column, naming the column
 * to take out in Visualize before changing the header row or swapping rows and columns.
 * @throws {CompositionError} When the new columns cannot make the chart's type.
 */
function preparedAgain(
  previous: StudioProject,
  project: StudioProject,
): StudioProject | NoticedProject {
  const table = preparedTable(project);
  const available = new Set(table.spec.data.flatMap(Object.keys));
  const lost = chartReads(previous).find((column) => !available.has(column));
  if (lost === undefined) {
    // A transpose can reuse all of the old names for different measures.
    if (
      readingOf(previous).transposed !== readingOf(project).transposed &&
      hasTotalSettings(previous)
    ) {
      const columns = project.sourceColumns ?? tableOf(project.spec)?.columns;
      if (columns)
        project = {
          ...project,
          sourceColumns: columns.map((column) => ({ ...column, total: false })),
        };
    }
    const prepared = prepareProject(project, project.recipe);
    const chart = chartOf(prepared.spec);
    if (!chart) return prepared;
    const spec = keepHighlights(chart);
    const notice = lostHighlights(chart, spec);
    return notice ? { project: { ...prepared, spec }, notice } : prepared;
  }
  const def = chartTypeDef(previous.chartType);
  const swapping = readingOf(previous).transposed !== readingOf(project).transposed;
  if (!def || mapOf(previous.spec)) {
    const action = swapping ? 'swapping rows and columns' : 'changing the header row';
    throw new OperationRefusedError(
      `${lost} is in the chart. Take it out in Visualize before ${action}.`,
    );
  }
  const profile = profileColumns(table.spec);
  if (
    (swapping || (readingOf(previous).headerRow && !readingOf(project).headerRow)) &&
    !profile.numbers &&
    def.roles.some(
      (role) =>
        role.id === 'values' && role.accepts.length === 1 && role.accepts.includes('number'),
    )
  )
    throw new OperationRefusedError(
      swapping
        ? 'Swapping rows and columns leaves no numeric Values. Choose Table in Chart type, then swap rows and columns.'
        : 'Reading the headings as data leaves no numeric Values. Choose Table in Chart type, then turn off First row is header.',
    );
  const spec = def.build(
    table.spec,
    autoAssign(
      def,
      profile,
      encodingRows(table.spec),
      readAssignment(previous.spec, previous.recipe),
    ),
  );
  const built = tableOf(spec);
  const reset =
    built && hasTotalSettings(previous)
      ? { ...built, columns: built.columns.map((column) => ({ ...column, total: false })) }
      : spec;
  const design = readingDesign(previous, table, withUnitDefaults(reset, table));
  return {
    project: updateSpec(design.table, design.spec),
    notice: [FIELDS_CHOSEN_AGAIN, ...design.losses].join(' '),
  };
}

/**
 * The project with its source read under `reading`, its chart prepared again.
 * @throws {OperationRefusedError} When a recipe step reads a vanished column.
 * @throws {ImportRefusedError} With the heading sentence when the new headings are empty or repeat.
 * @throws {CompositionError} When the chart's type cannot be drawn from the new columns.
 */
function reread(
  project: StudioProject,
  reading: SourceReading,
  context: OperationContext,
): StudioProject | NoticedProject {
  const next = withSource(project, rereadSource(project, reading, context.newId), reading);
  checkSteps(next);
  return preparedAgain(project, next);
}

/** The reading `project` records, or the default. */
function readingOf(project: StudioProject): SourceReading {
  return project.sourceReading ?? DEFAULT_READING;
}

/** The source reading operations, in the registry through `AREA_OPERATIONS`. */
export const sourceReadingOperations = [
  defineOperation({
    name: 'data.setHeaderRow',
    callInput: callInput<SetHeaderRowInput>(),
    parse: (input) => ({ on: readBoolean(input, 'on') }),
    label: ({ on }) => (on ? 'Use the first row as the header' : 'Read the first row as data'),
    run: (project, { on }, context) => {
      const reading = readingOf(project);
      if (reading.headerRow === on) return project;
      return reread(project, { ...reading, headerRow: on }, context);
    },
  }),
  defineOperation({
    name: 'data.transpose',
    callInput: callInput<TransposeInput>(),
    parse: (input) => {
      readObject(input, []);
      return {};
    },
    label: () => 'Swap rows and columns',
    run: (project, _input, context) => {
      checkSwapSize(project);
      checkNoHiddenColumns(project);
      const reading = readingOf(project);
      return reread(project, { ...reading, transposed: !reading.transposed }, context);
    },
  }),
] as const satisfies readonly AnyOperationDef[];
