import { describe, expect, it } from 'vitest';
import { brokenFilterChart, counter, westOnly } from '../test/fixtures/broken-recipe';
import { applyOk, expectEdit, run } from '../test/fixtures/operation-assertions';
import { filteredPublication } from '../test/fixtures/phase-3-projects';
import { dataTable } from '../test/generate/tables-custom';
import { encodingRows } from './composition';
import { importDelimited } from './document';
import { ProjectFormatError } from './errors';
import { tableProject } from './new-chart';
import {
  newProject,
  parseProject,
  prepareProject,
  type StudioProject,
  serializeProject,
  updateSpec,
} from './project';
import { brokenSteps } from './recipe/broken';
import type { RecipeStep } from './recipe/types';
import { replacedSource, replacementTargets, replaceSource } from './replace-source';
import { shippedData } from './shipped-data';
import { chartOf, tableOf } from './spec-kind';

/**
 * Which fields a replacement may feed, and how a replace restores a recipe input an earlier
 * replace dropped: the reopened "Western sales" chart, whose West filter lost Region.
 */

const AREA_ROWS = dataTable([
  { year: '2024', Area: 'West', value: '120' },
  { year: '2025', Area: 'East', value: '140' },
  { year: '2026', Area: 'West', value: '180' },
]).csv;
const BROKEN_NOTICE =
  'The new data has no Region column. 1 recipe step is broken: remap or remove it.';

/** `text` imported with row identities n1, n2 and on. */
function imported(text: string) {
  return importDelimited(text, counter('n'));
}

/** `[year, Region, value]` for each prepared row. */
function prepared(project: StudioProject): unknown[][] {
  return project.spec.data.map(({ year, Region, value }) => [year, Region, value]);
}

/** `project` with `recipe` in place of its own, as a saved file holds it, without replaying it. */
function savedWith(project: StudioProject, recipe: RecipeStep[]): StudioProject {
  return { ...project, recipe };
}

function targetNames(project: StudioProject) {
  const { paired, repairs } = replacementTargets(project, imported(AREA_ROWS), {});
  return [...paired, ...repairs].map(([field]) => field);
}

describe('replacementTargets', () => {
  it('offers the current fields and then the missing filter input, never the row identity', () => {
    expect(targetNames(brokenFilterChart())).toEqual(['year', 'value', 'Region']);
  });

  it('offers only the current fields when the recipe runs', () => {
    expect(targetNames(prepareProject(brokenFilterChart(), []))).toEqual(['year', 'value']);
  });

  it('leaves out a name only missing because an earlier summary removed it', () => {
    const summary: RecipeStep = {
      id: 'sum',
      owner: 'data',
      kind: 'summarize',
      groupby: ['year'],
      field: 'value',
      op: 'sum',
    };
    const project = savedWith(brokenFilterChart(), [summary, westOnly]);
    expect(brokenSteps(project.source, project.recipe).map(({ missing }) => missing)).toEqual([
      ['Region'],
    ]);
    expect(targetNames(project)).toEqual(['year', 'value']);
  });

  it('leaves out a name a later step derives, since supplying it would collide', () => {
    const margin: RecipeStep = {
      id: 'margin',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '+', field: 'value', field2: 'value' }, as: 'Region' },
    };
    const project = savedWith(brokenFilterChart(), [westOnly, margin]);
    expect(brokenSteps(project.source, project.recipe).map(({ missing }) => missing)).toEqual([
      ['Region'],
    ]);
    expect(targetNames(project)).toEqual(['year', 'value']);
  });
});

describe('replacedSource restoring a missing recipe input', () => {
  it('maps a new column onto the missing input and prepares the chart again', () => {
    const { project, notice } = replacedSource(brokenFilterChart(), imported(AREA_ROWS), {
      Region: 'Area',
    });
    expect(notice).toBeUndefined();
    expect(project.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 120, Region: 'West' },
      { _rowId: 'n2', year: '2025', value: 140, Region: 'East' },
      { _rowId: 'n3', year: '2026', value: 180, Region: 'West' },
    ]);
    expect(project.sourceColumns?.map(({ key }) => key)).toEqual(['year', 'value', 'Region']);
    expect(project.sourceFields?.Region).toEqual({ type: 'text' });
    expect(brokenSteps(project.source, project.recipe)).toEqual([]);
    expect(prepared(project)).toEqual([
      ['2024', 'West', 120],
      ['2026', 'West', 180],
    ]);
  });

  it('restores the input from a new column with its own name', () => {
    const text = AREA_ROWS.replace('Area', 'Region');
    const { project, notice } = replacedSource(brokenFilterChart(), imported(text), {});
    expect(notice).toBeUndefined();
    expect(prepared(project)).toEqual([
      ['2024', 'West', 120],
      ['2026', 'West', 180],
    ]);
  });

  it('keeps the step broken and the previous rows when nothing feeds the input', () => {
    const chart = brokenFilterChart();
    const { project, notice } = replacedSource(chart, imported(AREA_ROWS), {});
    expect(notice).toBe(BROKEN_NOTICE);
    expect(project.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 120 },
      { _rowId: 'n2', year: '2025', value: 140 },
      { _rowId: 'n3', year: '2026', value: 180 },
    ]);
    expect(project.recipe).toEqual(chart.recipe);
    // The kept West rows lose the column the source no longer has.
    expect(project.spec.data).toEqual(
      chart.spec.data.map(({ Region: _gone, ...row }: Record<string, unknown>) => row),
    );
  });

  it('ignores a mapping for a field that is neither current nor a missing input', () => {
    const chart = brokenFilterChart();
    const unmapped = replacedSource(chart, imported(AREA_ROWS), {});
    expect(replacedSource(chart, imported(AREA_ROWS), { Bogus: 'Area' })).toEqual(unmapped);
  });

  it('ignores a mapping onto a name an earlier step removes', () => {
    const summary: RecipeStep = {
      id: 'sum',
      owner: 'data',
      kind: 'summarize',
      groupby: ['year'],
      field: 'value',
      op: 'sum',
    };
    const project = savedWith(brokenFilterChart(), [summary, westOnly]);
    const { project: replaced } = replacedSource(project, imported(AREA_ROWS), { Region: 'Area' });
    expect(replaced.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 120 },
      { _rowId: 'n2', year: '2025', value: 140 },
      { _rowId: 'n3', year: '2026', value: 180 },
    ]);
  });

  it('refuses a mapping that feeds the input from a column another field already takes', () => {
    expect(() =>
      replacedSource(brokenFilterChart(), imported(AREA_ROWS), { Region: 'value' }),
    ).toThrow(new ProjectFormatError('Map each existing field to a different replacement column.'));
  });

  it('leaves the input absent when its own heading is mapped to another field', () => {
    const text = 'year,Region\n2024,7\n2025,8';
    const { project, notice } = replacedSource(brokenFilterChart(), imported(text), {
      value: 'Region',
    });
    expect(notice).toBe(BROKEN_NOTICE);
    expect(project.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 7 },
      { _rowId: 'n2', year: '2025', value: 8 },
    ]);
  });

  it('applies through data.replaceData as one Replace data step', () => {
    const chart = brokenFilterChart();
    const input = { imported: imported(AREA_ROWS), mapping: { Region: 'Area' } };
    expectEdit(
      chart,
      { name: 'data.replaceData', input },
      replacedSource(chart, input.imported, input.mapping).project,
      'Replace data',
    );
  });
});

it('never suggests a field a later stack generates for its labels', () => {
  const stack: RecipeStep = {
    id: 'years',
    owner: 'data',
    kind: 'stack',
    columns: ['year', 'value'],
    key: 'Region',
    value: 'Sales',
  };
  expect(targetNames(savedWith(brokenFilterChart(), [westOnly, stack]))).toEqual(['year', 'value']);
});

it('excludes reserved column names from the repair choices', () => {
  const filter: RecipeStep = {
    ...westOnly,
    conditions: [{ column: 'constructor', op: 'equals', value: 'West' }],
  };
  expect(targetNames(savedWith(brokenFilterChart(), [filter]))).toEqual(['year', 'value']);
});

it('restores a valid heading even when it shares a name with a method on Object', () => {
  const filter: RecipeStep = {
    ...westOnly,
    conditions: [{ column: 'toString', op: 'equals', value: 'West' }],
  };
  const chart = savedWith(brokenFilterChart(), [filter]);
  const result = replacedSource(chart, imported(AREA_ROWS), {});
  expect(brokenSteps(result.project.source, result.project.recipe)).toEqual([
    { step: filter, missing: ['toString'], taken: [] },
  ]);
  const restored = replacedSource(chart, imported(AREA_ROWS.replace('Area', 'toString')), {});
  expect(restored.project.spec.data.map((row) => row.value)).toEqual([120, 180]);
});

describe('replacement choices', () => {
  const original = tableProject(imported('State,2024\nMaryland,101652\nUtah,93421'));
  const incoming = imported('State,2025,Forecast,Unused\nMaryland,109500,12%,x\nUtah,96000,9%,y');
  const input = { imported: incoming, mapping: { '2024': '2025' } };

  it('updates the table heading, sort and published lists together, leaving custom labels alone', () => {
    const table = tableOf(original.spec);
    if (!table) throw new Error('Expected a table.');
    const before = updateSpec(
      { ...original, published: { columns: ['2024', 'State'], getTheData: ['2024'] } },
      {
        ...table,
        columns: [
          { key: 'State', label: 'Location', heatmap: { colorByField: '2024' } },
          { key: '2024', label: '2024', sortable: true },
        ],
        sort: { column: '2024', direction: 'desc' },
      },
    );
    const snapshot = structuredClone(before);
    const result = applyOk(before, 'data.replaceData', {
      mapping: { ...input.mapping, State: 'District' },
      imported: imported('District,2025\nMaryland,109500\nUtah,96000'),
      renameMapped: ['2024', 'State'],
    });
    expect(result.label).toBe('Replace data');
    const next = parseProject(serializeProject(result.project));
    const expected = [
      { key: 'District', label: 'Location', heatmap: { colorByField: '2025' } },
      { key: '2025', label: '2025', sortable: true },
    ];
    expect(next.sourceColumns).toEqual(expected);
    expect(tableOf(next.spec)?.columns).toEqual(expected);
    expect(tableOf(next.spec)?.sort).toEqual({ column: '2025', direction: 'desc' });
    expect(next.published).toEqual({ columns: ['2025', 'District'], getTheData: ['2025'] });
    expect(next.columns).toEqual({
      '2025': original.columns?.['2024'],
      District: original.columns?.State,
    });
    expect(next.sourceFields).toEqual({
      _rowId: { type: 'text', role: 'identity' },
      District: { type: 'text' },
      '2025': { type: 'number' },
    });
    expect(shippedData(next)).toEqual({
      columns: ['2025', 'District'],
      offerableColumns: ['2025', 'District'],
      rows: [
        { District: 'Maryland', '2025': 109500 },
        { District: 'Utah', '2025': 96000 },
      ],
      withheld: [],
      getTheData: { columns: ['2025'], rows: [{ '2025': 109500 }, { '2025': 96000 }] },
    });
    expect(before).toEqual(snapshot);
  });

  it('carries the replacement headings through authored calculations and grouped sampling', () => {
    // Gallery assignment would discard the imported transforms.
    const before = newProject({
      mark: 'line',
      data: dataTable([{ Year: 2024, State: 'Utah', Gross: 10, Fees: 2 }]).rows,
      transform: [
        { calculate: { op: '-', field: 'Gross', field2: 'Fees' }, as: 'Net' },
        { downsample: { points: 3, x: 'Year', y: ['Gross', 'Net'], groupby: ['State'] } },
      ],
      encoding: {
        x: { field: 'Year', type: 'ordinal' },
        y: { field: 'Net', type: 'quantitative' },
      },
    });
    const result = applyOk(before, 'data.replaceData', {
      imported: imported('Period,District,Revenue,Costs\n2025,Utah,30,3\n2026,Utah,50,4'),
      mapping: { Year: 'Period', State: 'District', Gross: 'Revenue', Fees: 'Costs' },
      renameMapped: ['Year', 'State', 'Gross', 'Fees'],
    });
    expect(result.label).toBe('Replace data');
    expect(chartOf(result.project.spec)?.transform).toEqual([
      { calculate: { op: '-', field: 'Revenue', field2: 'Costs' }, as: 'Net' },
      { downsample: { points: 3, x: 'Period', y: ['Revenue', 'Net'], groupby: ['District'] } },
    ]);
    expect(encodingRows(result.project.spec)).toEqual([
      { _rowId: 'n1', Period: 2025, District: 'Utah', Revenue: 30, Costs: 3, Net: 27 },
      { _rowId: 'n2', Period: 2026, District: 'Utah', Revenue: 50, Costs: 4, Net: 46 },
    ]);
  });

  it('renames a density transform input while preserving the label density setting', () => {
    // A gallery choice would discard the authored density transform.
    const before = newProject({
      mark: 'point',
      data: dataTable([{ auto: 1 }, { auto: 2 }]).rows,
      transform: [{ density: 'auto' }],
      labels: { density: 'auto' },
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'density', type: 'quantitative' },
      },
    });
    const result = applyOk(before, 'data.replaceData', {
      imported: imported('Price,Kind\n3,A\n5,B'),
      mapping: { auto: 'Price' },
      renameMapped: ['auto'],
    });
    expect(result.label).toBe('Replace data');
    const chart = chartOf(result.project.spec);
    expect([chart?.transform, chart?.labels]).toEqual([
      [{ density: 'Price' }],
      { density: 'auto' },
    ]);
  });

  it('can restore an original heading matched automatically by its import name', () => {
    const before = applyOk(original, 'data.renameColumn', {
      column: 'State',
      name: 'Place',
    }).project;
    const next = replaceSource(before, incoming, input.mapping, { renameMapped: ['Place'] });
    expect(next.source).toEqual([
      { _rowId: 'n1', State: 'Maryland', '2024': 109500 },
      { _rowId: 'n2', State: 'Utah', '2024': 96000 },
    ]);
    expect(next.sourceColumns).toEqual(original.sourceColumns);
    expect(next.columns).toEqual(original.columns);
  });

  it('shows the renamed heading when a previously hidden table column is restored', () => {
    const before = applyOk(original, 'tableColumn.hide', { ref: 'column:2024' }).project;
    const result = applyOk(before, 'data.replaceData', { ...input, renameMapped: ['2024'] });
    expect(result.label).toBe('Replace data');
    expect(tableOf(result.project.spec)?.columns).toEqual([
      { key: 'State', label: 'State', sortable: true, priority: 1 },
    ]);
    const shown = applyOk(result.project, 'table.showColumn', { field: '2025' });
    expect(tableOf(shown.project.spec)?.columns).toEqual([
      { key: 'State', label: 'State', sortable: true, priority: 1 },
      { key: '2025', label: '2025', sortable: true, priority: 1 },
    ]);
  });

  it('keeps selected extras in Data with their reading and out of the displayed table and downloads', () => {
    const result = applyOk(original, 'data.replaceData', { ...input, keepExtra: ['Forecast'] });
    expect(result.label).toBe('Replace data');
    const next = parseProject(serializeProject(result.project));
    expect(next.source).toEqual([
      { _rowId: 'n1', State: 'Maryland', '2024': 109500, Forecast: 12 },
      { _rowId: 'n2', State: 'Utah', '2024': 96000, Forecast: 9 },
    ]);
    expect(next.sourceFields).toEqual({
      ...original.sourceFields,
      Forecast: { type: 'number', representation: 'percent' },
    });
    expect(next.columns).toEqual({ ...original.columns, Forecast: incoming.columns?.Forecast });
    expect(next.sourceColumns).toEqual(original.sourceColumns);
    expect(tableOf(next.spec)?.columns).toEqual(original.sourceColumns);
    expect(shippedData(next)).toEqual({
      columns: ['2024', 'State'],
      offerableColumns: ['2024', 'State', 'Forecast'],
      rows: [
        { State: 'Maryland', '2024': 109500 },
        { State: 'Utah', '2024': 96000 },
      ],
      withheld: ['Forecast'],
      getTheData: null,
    });
  });

  it('filters on the renamed hidden field without publishing its values', () => {
    const before = applyOk(filteredPublication(), 'data.setColumnHidden', {
      column: 'Region',
      hidden: true,
    }).project;
    const result = applyOk(before, 'data.replaceData', {
      imported: imported('Year,Area,Rate,Note\n2023,South,5,Final\n2024,North,7,Estimate'),
      mapping: { Region: 'Area' },
      renameMapped: ['Region'],
    });
    expect(result.label).toBe('Replace data');
    expect(result.project.recipe).toEqual([
      {
        id: 'north',
        kind: 'filter',
        owner: 'data',
        match: 'all',
        conditions: [{ column: 'Area', op: 'equals', value: 'North' }],
      },
    ]);
    expect(result.project.columns?.Area).toEqual({
      hidden: true,
      importedAs: 'Area',
      format: { type: 'text' },
    });
    expect(result.project.source).toEqual([
      { _rowId: 'n1', Year: 2023, Area: 'South', Rate: 5, Note: 'Final' },
      { _rowId: 'n2', Year: 2024, Area: 'North', Rate: 7, Note: 'Estimate' },
    ]);
    expect(result.project.spec.data).toEqual([
      { _rowId: 'n2', Year: 2024, Rate: 7, Note: 'Estimate' },
    ]);
    expect(shippedData(result.project)).toEqual({
      columns: ['Year', 'Rate'],
      offerableColumns: ['Year', 'Rate', 'Note'],
      rows: [{ Year: 2024, Rate: 7 }],
      withheld: ['Note', 'Area'],
      getTheData: null,
    });
  });

  it.each([
    ['a non-list', { keepExtra: 'Forecast' }, '“keepExtra” must be a list of column names.'],
    [
      'a non-text target',
      { renameMapped: [2024] },
      '“renameMapped” must be a list of column names.',
    ],
    [
      'a repeated target',
      { renameMapped: ['2024', '2024'] },
      '“renameMapped” must contain unique, nonempty column names.',
    ],
    [
      'an empty name',
      { keepExtra: [' '] },
      '“keepExtra” must contain unique, nonempty column names.',
    ],
  ] as const)('rejects %s while reading choices', (_description, choices, message) => {
    expect(run(original, 'data.replaceData', { ...input, ...choices })).toEqual({
      ok: false,
      reason: 'input',
      message,
    });
  });

  it.each([
    [
      'an extra that was mapped',
      { keepExtra: ['2025'] },
      '“2025” must be an unused column in the replacement data.',
    ],
    [
      'a missing extra',
      { keepExtra: ['Ghost'] },
      '“Ghost” must be an unused column in the replacement data.',
    ],
    [
      'an unmapped rename',
      { renameMapped: ['Forecast'] },
      'Map “Forecast” to a different replacement heading before renaming it.',
    ],
    [
      'a name already used by another target',
      { mapping: { State: '2025', '2024': 'State' }, renameMapped: ['2024'] },
      '“State” is already used in this project. Choose another heading.',
    ],
    [
      'the existing row identity',
      { imported: imported('State,2025,_rowId\nUtah,9,private'), keepExtra: ['_rowId'] },
      '“_rowId” is reserved. Choose another heading.',
    ],
    [
      'a reserved destination',
      {
        imported: { ...incoming, fields: { ...incoming.fields, constructor: 'number' } },
        mapping: { '2024': 'constructor' },
        renameMapped: ['2024'],
      },
      '“constructor” is reserved. Choose another heading.',
    ],
  ] as const)('refuses %s before replacing any rows', (_description, choices, message) => {
    expect(run(original, 'data.replaceData', { ...input, ...choices })).toEqual({
      ok: false,
      reason: 'refused',
      message,
    });
  });

  it('refuses to overwrite privacy settings left by an earlier removal', () => {
    const hidden = applyOk(filteredPublication(), 'data.setColumnHidden', {
      column: 'Note',
      hidden: true,
    }).project;
    // A replacement removes the field but preserves its hidden setting for a later import.
    const before = applyOk(hidden, 'data.replaceData', {
      imported: imported('Year,Rate,Region\n2025,7,North'),
      mapping: {},
    }).project;
    expect(before.columns?.Note).toEqual({ hidden: true });
    expect(
      run(before, 'data.replaceData', {
        imported: imported('Year,Rate,Note\n2025,7,North'),
        mapping: { Region: 'Note' },
        renameMapped: ['Region'],
      }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: '“Note” is already used in this project. Choose another heading.',
    });
  });

  it('refuses a retained column that a previous download setting would expose', () => {
    const before = {
      ...original,
      published: { columns: 'chart', getTheData: ['Forecast'] },
    } satisfies StudioProject;
    expect(run(before, 'data.replaceData', { ...input, keepExtra: ['Forecast'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: '“Forecast” is already used in this project. Choose another heading.',
    });
  });

  it('refuses a new column that would take a derived heading', () => {
    const before = prepareProject(original, [
      {
        id: 'estimate',
        owner: 'data',
        kind: 'derive',
        transform: { calculate: { op: '+', field: '2024', field2: '2024' }, as: 'Forecast' },
      },
    ]);
    expect(run(before, 'data.replaceData', { ...input, keepExtra: ['Forecast'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: '“Forecast” is already used in this project. Choose another heading.',
    });
  });
});
