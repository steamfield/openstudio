/**
 * Chart projects built the way a person builds them: import a table, choose a chart type, type the
 * title, source and notes, adjust a few Refine settings, add a note. Every step is a real
 * operation, so the result is a valid project the editor could have produced.
 */
import type { Faker } from '@faker-js/faker';
import { chartTypeDef } from '../../src/chart-types/registry';
import type { ColumnAssignment, GalleryTypeId } from '../../src/chart-types/types';
import { importDelimited } from '../../src/document';
import type { BundledGeographyId } from '../../src/geography/types';
import { tableProject } from '../../src/new-chart';
import { applyOperation } from '../../src/operations/apply';
import type { OperationCall, OperationContext } from '../../src/operations/types';
import type { StudioProject } from '../../src/project';
import type { ThemeInput } from '../../src/theme/types';
import { CHART_PLANS } from './chart-plans';
import { GENERATED_SETS } from './map-sets';
import type { MeasureName } from './measures';
import { refineCalls } from './refine-choices';
import { DEFAULT_SEED, FIXED_NOW, fakerFor, sequentialIds } from './seed';
import type { GeneratedTable } from './table-core';

/** What a test can pin on a generated chart. Anything left out is drawn from the seed. */
export interface ChartOptions {
  /** The seed for the data and the words; the same seed gives the same chart. */
  seed?: number;
  /** The title, subtitle, source, notes (the chart's footer) and byline, instead of generated ones. */
  title?: string;
  subtitle?: string;
  source?: string;
  notes?: string;
  byline?: string;
  /** Build the chart from this table instead of generating one for the type. */
  table?: GeneratedTable;
  /** The exact number of data rows, for a type whose table can be sized. */
  rows?: number;
  /** How many series a multi-series chart has. */
  series?: number;
  /** The measure a chart over time or places is about. */
  measure?: MeasureName;
  /** How many value cells to leave blank. */
  missing?: number;
  /** The boundary set a map is drawn on. */
  geography?: BundledGeographyId;
  /** How many Refine settings to change, 2 unless pinned; 0 leaves the type's defaults. */
  refine?: number;
  /** How many text notes to add on a chart that has a time or number axis, none unless pinned. */
  annotations?: number;
  /** The theme the chart starts in, instead of Clarity. */
  theme?: ThemeInput;
  /** Operations applied last, to set exactly what a test asserts on. */
  edits?: readonly OperationCall[];
}

/** A generated chart with the table it was built from. */
export interface ChartFixture {
  project: StudioProject;
  table: GeneratedTable;
}

/** The roles of `table` that `type` has, in the shape `chartType.choose` takes. */
function assignmentFor(type: GalleryTypeId, table: GeneratedTable): ColumnAssignment {
  const def = chartTypeDef(type);
  const assignment: ColumnAssignment = {};
  for (const role of def?.roles ?? []) {
    const columns = table.roles[role.id];
    if (columns?.length) assignment[role.id] = columns;
  }
  return assignment;
}

/** One text note, anchored on the middle row's label and value. */
function noteCalls(
  faker: Faker,
  table: GeneratedTable,
  type: GalleryTypeId,
  count: number,
): OperationCall[] {
  if (count === 0) return [];
  const labelColumn = table.roles.labels?.[0];
  const valueColumn = table.roles.values?.[0];
  if (!labelColumn || !valueColumn || !['line', 'area', 'stacked-area', 'column'].includes(type))
    throw new RangeError(
      `Notes anchor on a label and a value, so ${type} charts cannot take them from a generated table. Add the note with an operation in \`edits\`.`,
    );
  const rows = table.rows.filter((row) => typeof row[valueColumn] === 'number');
  const notes = ['A new law takes effect', 'Recession', 'Peak', 'Data revised'];
  return faker.helpers.arrayElements(rows, Math.min(count, rows.length)).map((row, index) => ({
    name: 'annotation.add',
    input: {
      draft: {
        kind: 'text',
        axis: 'y',
        x: String(row[labelColumn]),
        y: String(row[valueColumn]),
        text: notes[index % notes.length],
      },
    },
  }));
}

/** The text a chart carries: the table's words with a test's own on top. */
function chromeCalls(table: GeneratedTable, options: ChartOptions): OperationCall[] {
  const text = {
    title: options.title ?? table.text.title,
    subtitle: options.subtitle ?? table.text.subtitle,
    source: options.source ?? table.text.source,
    footer: options.notes ?? table.text.note,
    byline: options.byline ?? table.text.byline,
  };
  return Object.entries(text).map(([key, value]) => ({
    name: 'text.set',
    input: { key, text: value },
  }));
}

/**
 * Applies `calls` in order and returns the result.
 * @throws {Error} Naming the call and its refusal, when an operation refuses one.
 */
function applyAll(
  start: StudioProject,
  calls: readonly OperationCall[],
  context: OperationContext,
  what: string,
): StudioProject {
  let project = start;
  for (const call of calls) {
    const result = applyOperation(project, call, context);
    if (!result.ok)
      throw new Error(
        `${what}: ${call.name} was refused (${result.reason}): ${result.message} Input: ${JSON.stringify(call.input)}`,
      );
    project = result.project;
  }
  return project;
}

/**
 * The project a person gets by pasting a generated table: a table chart with its rows read from
 * the table's CSV, with stable row ids.
 */
export function pastedProject(table: GeneratedTable, theme?: ThemeInput): StudioProject {
  return tableProject(importDelimited(table.csv, sequentialIds('row')), theme);
}

/**
 * A chart of `type` with the table it was built from, made by the steps a user takes: paste the
 * data, choose the type, write the text, change a few settings. Maps are drawn on generated
 * boundary sets with the real places' ids, with the boundaries attached as they are when a chart
 * is open.
 * @throws {Error} When an operation refuses a step, naming it; a test that pins `edits` or
 * `table` against the type's rules sees the refusal's own sentence.
 * @throws {RangeError} When `rows`, `series` or `missing` cannot make a table of that shape.
 * @example chartFixture('line', { seed: 7, title: 'Jobs recover', rows: 12, series: 2 }).project
 */
export function chartFixture(type: GalleryTypeId, options: ChartOptions = {}): ChartFixture {
  const { seed = DEFAULT_SEED, refine = 2, annotations = 0 } = options;
  const plan = CHART_PLANS[type];
  const geography = options.geography ?? plan.geography;
  const table =
    options.table ??
    plan.table({
      seed,
      rows: options.rows,
      series: options.series,
      measure: options.measure,
      missing: options.missing ?? 0,
      geography,
    });
  const faker = fakerFor(seed, `chart-${type}`);
  const context: OperationContext = {
    now: () => FIXED_NOW.getTime(),
    newId: sequentialIds('note'),
    geography: GENERATED_SETS,
  };
  const choose: OperationCall[] =
    type === 'table'
      ? []
      : [
          {
            name: 'chartType.choose',
            input:
              type === 'choropleth' || type === 'symbolMap'
                ? { type, geography: table.place?.geography ?? geography }
                : { type, assignment: assignmentFor(type, table) },
          },
        ];
  const calls = [
    ...choose,
    ...chromeCalls(table, options),
    ...refineCalls(type, faker, table, refine),
    ...noteCalls(faker, table, type, annotations),
    ...(options.edits ?? []),
  ];
  const project = applyAll(
    pastedProject(table, options.theme),
    calls,
    context,
    `chartFixture('${type}', seed ${seed})`,
  );
  return { project, table };
}

/** {@link chartFixture}'s project alone, for a test that does not need the table. */
export function chartProject(type: GalleryTypeId, options: ChartOptions = {}): StudioProject {
  return chartFixture(type, options).project;
}
