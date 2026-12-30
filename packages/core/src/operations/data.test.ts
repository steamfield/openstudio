import { describe, expect, expectTypeOf, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import {
  finishedBars,
  finishedMap,
  finishedSequence,
  finishedTable,
} from '../../test/generate/data-changes';
import { sequentialIds } from '../../test/generate/ids';
import { dataTable } from '../../test/generate/tables-custom';
import { coerceField, importDelimited } from '../document';
import { tableProject } from '../new-chart';
import {
  newProject,
  type Preparation,
  prepareProject,
  replaceSource,
  type StudioProject,
  updateSpec,
} from '../project';
import { PLAIN_NUMBER } from '../reading/numbers';
import type { NumberFormat } from '../reading/types';
import { withDataSteps } from '../recipe/data-steps';
import type { RecipeStep } from '../recipe/types';
import type { OperationName } from './types';

// Keep the imported number format and text override on ISO dates across data edits.
const spec = {
  type: 'table' as const,
  data: dataTable([
    { region: 'North', Year: '2024-01-01', value: 10 },
    { region: 'North', Year: '2025-01-01', value: 30 },
    { region: 'South', Year: '2024-01-01', value: 20 },
  ]).rows,
  columns: [{ key: 'region' }, { key: 'Year' }, { key: 'value', format: '.1f' }],
  fields: { Year: { type: 'text' as const } },
};
const original = newProject(spec);
const columnsFilter: RecipeStep = {
  id: 'columns-filter',
  owner: 'columns',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'region', op: 'equals', value: 'North' }],
};
const multiFilter: RecipeStep = {
  id: 'data-multiple',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [
    { column: 'region', op: 'equals', value: 'South' },
    { column: 'value', op: 'equals', value: '20' },
  ],
};
const project = prepareProject(original, [columnsFilter]);
const filter = { field: 'region', value: 'North' };
const summary: NonNullable<Preparation['summary']> = {
  groupby: ['region'],
  field: 'value',
  op: 'sum',
};

function prepare(start: typeof original, draft: Preparation, id = 'phase-3-id') {
  return prepareProject(
    start,
    withDataSteps(start.recipe, draft, () => id),
  );
}

const filtered = prepare(project, { filter }, 'data-filter');
const summarized = prepare(filtered, { filter, summary });

describe('Data operations', () => {
  it('edits source cells and prepares them again', () => {
    const source = project.source.map((row, i) =>
      i === 0 ? { ...row, value: coerceField('15', 'number') } : row,
    );
    const { sourceFields } = project;
    expectEdit(
      project,
      { name: 'data.editSource', input: { source, sourceFields } },
      prepareProject({ ...project, source, sourceFields }, project.recipe),
      'Edit the data',
    );
  });

  it('reads the Year column as dates at the precision written and preserves the recipe', () => {
    const sourceFields = { ...project.sourceFields, Year: { type: 'date' as const } };
    expectEdit(
      project,
      { name: 'data.setColumnType', input: { column: 'Year', type: 'date' } },
      prepareProject({ ...project, sourceFields }, project.recipe),
      'Read Year as date',
    );
  });

  it('refuses a type change with the cell sentence when a cell cannot be read as a date', () => {
    const start = newProject({ ...spec, data: [{ ...spec.data[0], Year: '2024' }] });
    expect(run(start, 'data.setColumnType', { column: 'Year', type: 'date' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: "“2024” isn't a date. Year reads dates like YYYY-MM-DD.",
    });
  });

  it('keeps only matching rows', () => {
    expectEdit(
      original,
      { name: 'data.setFilter', input: { column: 'region', value: 'North' } },
      prepare(original, { filter }),
      'Filter to region North',
    );
  });

  it('refuses a filter whose field has disappeared', () => {
    expect(run(project, 'data.setFilter', { column: 'missing', value: 'North' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'The filter field is missing from the source.',
    });
  });

  it('clears only the Data filter and keeps the summary', () => {
    expectEdit(
      summarized,
      { name: 'data.clearFilter', input: {} },
      prepare(summarized, { summary }),
      'Remove the filter',
    );
  });

  it('summarizes the filtered rows and keeps the Data filter', () => {
    expectEdit(
      filtered,
      { name: 'data.setSummary', input: summary },
      summarized,
      'Summarize: sum of value by region',
    );
  });

  it('clears only the Data summary and keeps the filter', () => {
    expectEdit(
      summarized,
      { name: 'data.clearSummary', input: {} },
      prepare(summarized, { filter }),
      'Remove the summary',
    );
  });

  it('clears the editable filter and keeps a saved multi-condition filter', () => {
    const start = prepare(prepareProject(original, [multiFilter]), {
      filter: { ...filter, value: 'South' },
    });
    expectEdit(
      start,
      { name: 'data.clearFilter', input: {} },
      prepareProject(start, [multiFilter]),
      'Remove the filter',
    );
  });

  it('agrees on a no-op when neither clearing nor applying has an editable filter to remove', () => {
    const start = prepareProject(original, [multiFilter]);
    const cleared = run(start, 'data.clearFilter', {});
    const applied = run(start, 'data.setPreparation', {});
    expect(cleared.ok && cleared.project).toBe(start);
    expect(applied.ok && applied.project).toBe(start);
  });

  it('keeps saved filters when clearing a summary with no editable filter', () => {
    const start = prepare(prepareProject(original, [multiFilter]), { summary });
    expectEdit(
      start,
      { name: 'data.clearSummary', input: {} },
      prepareProject(start, [multiFilter]),
      'Remove the summary',
    );
  });

  it('applies both draft steps together, keeping the existing filter id', () => {
    const start = prepare(original, { filter }, 'data-filter');
    const draft = { filter: { ...filter, value: 'South' }, summary };
    expectEdit(
      start,
      { name: 'data.setPreparation', input: draft },
      prepare(start, draft),
      'Apply preparation',
    );
  });

  it.each([
    [{ filter }, 'Filter to region North'],
    [{ summary }, 'Summarize: sum of value by region'],
  ])('names the only step changed by Apply preparation for %j', (draft, label) => {
    expectEdit(
      original,
      { name: 'data.setPreparation', input: draft },
      prepare(original, draft),
      label,
    );
  });

  it('refuses an invalid final preparation without applying its filter', () => {
    const draft = { filter, summary: { ...summary, groupby: ['missing'] } };
    expect(run(original, 'data.setPreparation', draft)).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Choose distinct, available grouping fields and a separate summary field.',
    });
  });

  const imported = importDelimited(
    dataTable([
      { place: 'North', period: '2026', amount: '9' },
      { place: 'South', period: '2026', amount: '7' },
    ]).csv,
  );
  const mapping = { region: 'place', Year: 'period', value: 'amount' };

  it('maps replacement rows into the existing design and replays the recipe', () => {
    expectEdit(
      project,
      { name: 'data.replaceData', input: { imported, mapping } },
      replaceSource(project, imported, mapping),
      'Replace data',
    );
  });

  it.each([
    [{ region: 'place', Year: 'period' }, 'Map the replacement fields: value.'],
    [
      { region: 'place', Year: 'period', value: 'period' },
      'Map each existing field to a different replacement column.',
    ],
  ])('refuses a replacement with mapping %j', (badMapping, message) => {
    expect(run(project, 'data.replaceData', { imported, mapping: badMapping })).toMatchObject({
      ok: false,
      reason: 'refused',
      message,
    });
  });

  it('refuses a replacement that removes numeric axis data', () => {
    // Keep the imported channels and metadata that this test reads.
    const line = newProject({
      mark: 'line',
      data: spec.data,
      encoding: {
        x: { field: 'Year', type: 'ordinal' },
        y: { field: 'value', type: 'quantitative' },
      },
    });
    const textValues = importDelimited(
      dataTable([{ place: 'North', period: '2026', amount: 'unknown' }]).csv,
    );
    expect(run(line, 'data.replaceData', { imported: textValues, mapping })).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        'The value axis needs numeric data. Correct the replacement column before importing.',
    });
  });

  it('edits appearance through JSON while preserving source and preparation', () => {
    const edited = { ...project.spec, chrome: { title: 'New design' } };
    expectEdit(
      project,
      { name: 'document.replaceSpec', input: { spec: edited } },
      updateSpec(project, edited),
      'Edit the JSON',
    );
  });

  it('refuses JSON that changes prepared rows', () => {
    expect(run(project, 'document.replaceSpec', { spec })).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        'This JSON changes prepared rows. Choose Import data, then Start a new chart, to replace the source. Appearance-only edits preserve your source and preparation.',
    });
  });

  it('refuses a second summary when Columns manages the existing one', () => {
    const start = prepareProject(original, [
      { ...summary, id: 'columns-summary', owner: 'columns', kind: 'summarize' },
    ]);
    expect(run(start, 'data.setSummary', summary)).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'A recipe holds one summary step.',
    });
  });

  it.each<[OperationName, unknown, string?]>([
    ['data.editSource', { source: 'bad' }, 'source'],
    ['data.setColumnType', { column: 'Year', type: 'currency' }, 'type'],
    ['data.setFilter', { column: 'region', value: 1 }, 'value'],
    ['data.clearFilter', 'not an input object'],
    ['data.setSummary', { groupby: ['region'], field: 'value', op: 'median' }, 'op'],
    ['data.clearSummary', 'not an input object'],
    ['data.setPreparation', { filter: null }, 'filter'],
    ['data.setPreparation', { summary: { ...summary, groupby: [42] } }, 'groupby'],
    ['data.replaceData', { imported, mapping: false }, 'mapping'],
    ['document.replaceSpec', { spec: 12 }, 'spec'],
  ])('%s rejects malformed input', (name, input, field) => {
    expectBadInput(project, name, input, field);
  });
});

/** Deterministic row identities, so expected rows can be written out in full. */
function rowIds() {
  let next = 0;
  return () => `row-${++next}`;
}

/** A new table chart from pasted text, as the new-chart screen makes it. */
function pasted(text: string) {
  return tableProject(importDelimited(text, rowIds()));
}

const GERMAN: NumberFormat = { ...PLAIN_NUMBER, decimal: ',', group: '.' };

describe('A replace keeps the current reading when the new values read under it', () => {
  it('keeps a numeric Year a number on a quantitative axis instead of reading it as dates', () => {
    // Keep the imported channels and metadata that this test reads.
    const line = newProject({
      mark: 'point',
      // Pasting these cells would change their types or values.
      data: [
        { Year: 2020, value: 1 },
        { Year: 2021, value: 2 },
      ],
      encoding: {
        x: { field: 'Year', type: 'quantitative' },
        y: { field: 'value', type: 'quantitative' },
      },
    });
    const imported = importDelimited(
      dataTable([
        { Year: '2023', value: '5' },
        { Year: '2024', value: '6' },
      ]).csv,
      rowIds(),
    );
    const result = run(line, 'data.replaceData', { imported, mapping: {} });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.source).toEqual([
      { _rowId: 'row-1', Year: 2023, value: 5 },
      { _rowId: 'row-2', Year: 2024, value: 6 },
    ]);
    expect(result.project.sourceFields?.Year).toEqual({ type: 'number' });
  });

  it('keeps a grouped decimal-comma format when the new values read under it', () => {
    const start = pasted('region;Rate\nNorth;1.234,5\nSouth;2.000,25');
    const imported = importDelimited('region;Rate\nNorth;1,5\nSouth;2,25', rowIds());
    const result = run(start, 'data.replaceData', { imported, mapping: {} });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.source.map(({ Rate }) => Rate)).toEqual([1.5, 2.25]);
    expect(result.project.columns?.Rate).toEqual({
      importedAs: 'Rate',
      format: { type: 'number', number: GERMAN },
    });
  });

  it('takes the new reading when the new values do not read under the current one', () => {
    const start = pasted('region,value\nNorth,10\nSouth,20');
    const imported = importDelimited(
      dataTable([
        { region: 'North', value: 'about ten' },
        { region: 'South', value: 'twenty' },
      ]).csv,
      rowIds(),
    );
    const result = run(start, 'data.replaceData', { imported, mapping: {} });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.source.map(({ value }) => value)).toEqual(['about ten', 'twenty']);
    expect(result.project.sourceFields?.value).toEqual({ type: 'text' });
    expect(result.project.columns?.value).toEqual({
      importedAs: 'value',
      format: { type: 'text' },
    });
  });

  it('matches a renamed column to the new heading it was first imported as', () => {
    const start = pasted('region,Unemployment rate\nNorth,4.1\nSouth,3.9');
    const renamed: StudioProject = {
      ...start,
      columns: {
        ...start.columns,
        'Unemployment rate': { ...start.columns?.['Unemployment rate'], importedAs: 'Rate' },
      },
    };
    const replacement = importDelimited(
      dataTable([
        { region: 'North', Rate: '5.2' },
        { region: 'South', Rate: '6.1' },
      ]).csv,
      rowIds(),
    );
    expectEdit(
      renamed,
      { name: 'data.replaceData', input: { imported: replacement, mapping: {} } },
      replaceSource(renamed, replacement, { 'Unemployment rate': 'Rate' }),
      'Replace data',
    );
  });
});

it.each([
  [
    'line',
    finishedSequence,
    'Date,State,Sales\n2024-01-01,Ohio,10',
    { Date: '2024-01-01', State: 'Ohio', Sales: 10 },
  ],
  ['table', finishedTable, 'North,5.5\nWest,10', { North: 'West', '5.5': 10 }],
  [
    'bar',
    finishedBars,
    'State,Sales,Internal\nOhio,10,C',
    { State: 'Ohio', Sales: 10, Internal: 'C' },
  ],
  ['map', finishedMap, 'State,Sales\nOhio,10', { State: 'Ohio', Sales: 10 }],
] as const)(
  'a finished %s keeps every authored project field on replacement',
  (kind, build, csv, row) => {
    // Decide how new project fields behave on replacement, including optional ones.
    type Preserved =
      | 'format'
      | 'version'
      | 'writtenBy'
      | 'chartType'
      | 'sourceKey'
      | 'sourceColumns'
      | 'sourceFields'
      | 'columns'
      | 'tableSettings'
      | 'refineSettings'
      | 'recipe'
      | 'published'
      | 'theme'
      | 'geography'
      | 'sequence'
      | 'socialLayouts';
    type Rebuilt = 'source' | 'spec';
    type Reset = 'sourceReading' | 'dataOrigin';
    type Reserved = 'linkedSource' | 'story' | 'tables';
    expectTypeOf<keyof StudioProject>().toEqualTypeOf<Preserved | Rebuilt | Reset | Reserved>();
    const before = build();
    const imported = importDelimited(csv, sequentialIds('new'));
    const source = [{ ...row, _rowId: 'new-1' }];
    const data =
      kind === 'table' || kind === 'line'
        ? source
        : [
            {
              State: 'Ohio',
              Sales: 10,
              _rowId: 'new-1',
              ...(kind === 'map' && { 'Region id': '39' }),
            },
          ];
    expect(run(before, 'data.replaceData', { imported, mapping: {} })).toEqual({
      ok: true,
      label: 'Replace data',
      project: { ...before, source, spec: { ...before.spec, data } },
    });
  },
);
