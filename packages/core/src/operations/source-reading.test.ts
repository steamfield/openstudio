import { describe, expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { applyOk, run } from '../../test/fixtures/operation-assertions';
import { finishedLine, finishedTable } from '../../test/generate/data-changes';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { parseProject, prepareProject, type StudioProject, serializeProject } from '../project';
import type { SourceReading } from '../project-format/types';
import type { RecipeStep } from '../recipe/types';
import { chartOf, tableOf } from '../spec-kind';

/** Header row and swap: what they do to the source, the readings and the state they record. */

const DEFAULT_READING: SourceReading = { headerRow: true, transposed: false };

/** A pasted table read as an author's paste is, with row identities r1, r2 and on. */
function pasted(text: string): StudioProject {
  return tableProject(importDelimited(text, counter('r')));
}

/** The source rows without their identity, so a table compares by what it holds. */
function cells(project: StudioProject): Record<string, unknown>[] {
  return project.source.map(({ _rowId: _id, ...row }) => row);
}

/** Each source column's heading and how it was read, in column order. */
function readings(project: StudioProject): [string, string | undefined][] {
  return Object.entries(project.sourceFields ?? {})
    .filter(([, field]) => field.role !== 'identity')
    .map(([name, field]) => [name, field.type]);
}

/** The reading state a project records, with an absent state meaning the default. */
function readingOf(project: StudioProject): SourceReading {
  return project.sourceReading ?? DEFAULT_READING;
}

const YEARS = 'year,value\n2019,1\n2020,2';
const ITEMS = 'item,Q1,Q2,Q3\nApples,10,20,30\nPears,40,50,60';

describe('data.setHeaderRow', () => {
  it('turns the headings into the first data row, names columns Column 1, Column 2 and reads types again', () => {
    const start = pasted(YEARS);
    expect(readings(start)).toEqual([
      ['year', 'date'],
      ['value', 'number'],
    ]);

    const result = applyOk(start, 'data.setHeaderRow', { on: false });
    expect(result.label).toBe('Read the first row as data');
    expect(cells(result.project)).toEqual([
      { 'Column 1': 'year', 'Column 2': 'value' },
      { 'Column 1': '2019', 'Column 2': '1' },
      { 'Column 1': '2020', 'Column 2': '2' },
    ]);
    expect(readings(result.project)).toEqual([
      ['Column 1', 'text'],
      ['Column 2', 'text'],
    ]);
    expect(result.project.source).toHaveLength(3);
  });

  it('restores the original headings and readings when turned on again', () => {
    const start = pasted(YEARS);
    const off = applyOk(start, 'data.setHeaderRow', { on: false }).project;
    const back = applyOk(off, 'data.setHeaderRow', { on: true });
    expect(back.label).toBe('Use the first row as the header');
    expect(cells(back.project)).toEqual(cells(start));
    expect(readings(back.project)).toEqual(readings(start));
    expect(back.project.columns).toEqual(start.columns);
  });

  it('records the state in sourceReading, and it survives saving and opening the file', () => {
    const start = pasted(YEARS);
    expect(readingOf(start)).toEqual(DEFAULT_READING);

    const off = applyOk(start, 'data.setHeaderRow', { on: false }).project;
    expect(off.sourceReading).toEqual({ headerRow: false, transposed: false });
    const reopened = parseProject(serializeProject(off));
    expect(reopened.sourceReading).toEqual({ headerRow: false, transposed: false });
    expect(cells(reopened)).toEqual(cells(off));

    const on = applyOk(off, 'data.setHeaderRow', { on: true }).project;
    expect(readingOf(on)).toEqual(DEFAULT_READING);
  });

  it('refuses turning the header on when the first row repeats a value, with the heading sentence', () => {
    const off = applyOk(pasted(YEARS), 'data.setHeaderRow', { on: false }).project;
    const repeated = applyOk(off, 'data.setCells', {
      start: { row: 0, column: 'Column 2' },
      cells: [['year']],
    }).project;
    expect(run(repeated, 'data.setHeaderRow', { on: true })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Row 1 is the header. Columns 1 and 2 are both called year.',
    });
  });

  it('refuses when a recipe step reads a column the new headings lack, with that step’s sentence', () => {
    const step = {
      id: 'in-2019',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'year', op: 'equals', value: '2019' }],
    } satisfies RecipeStep;
    const filtered = prepareProject(pasted(YEARS), [step]);
    expect(run(filtered, 'data.setHeaderRow', { on: false })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'year is used by the recipe step “Filtered: year = 2019”. Remove that step first.',
    });
  });
});

describe('data.transpose', () => {
  it('turns a 3 by 4 table into 4 by 3 with the first column’s values as headings', () => {
    const result = applyOk(pasted(ITEMS), 'data.transpose', {});
    expect(result.label).toBe('Swap rows and columns');
    expect(cells(result.project)).toEqual([
      { item: 'Q1', Apples: 10, Pears: 40 },
      { item: 'Q2', Apples: 20, Pears: 50 },
      { item: 'Q3', Apples: 30, Pears: 60 },
    ]);
    expect(readings(result.project)).toEqual([
      ['item', 'text'],
      ['Apples', 'number'],
      ['Pears', 'number'],
    ]);
    expect(result.project.sourceReading).toEqual({ headerRow: true, transposed: true });
  });

  it('returns the original table and readings when swapped twice', () => {
    const start = pasted(ITEMS);
    const once = applyOk(start, 'data.transpose', {}).project;
    const twice = applyOk(once, 'data.transpose', {}).project;
    expect(cells(twice)).toEqual(cells(start));
    expect(readings(twice)).toEqual(readings(start));
    expect(twice.columns).toEqual(start.columns);
    expect(readingOf(twice)).toEqual(DEFAULT_READING);
  });

  it.each([
    ['repeats', 'item,Q1\nApples,1\nApples,2'],
    ['an empty value', 'item,Q1\nApples,1\n,2'],
  ])('refuses a first column with %s, with the heading sentence', (_name, text) => {
    expect(run(pasted(text), 'data.transpose', {})).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        _name === 'repeats'
          ? 'Row 1 is the header. Columns 2 and 3 are both called Apples.'
          : 'Row 1 is the header. Column 3 has no heading.',
    });
  });

  /** A table of `count` rows keyed by 1 to `count`. */
  function tallRows(count: number): StudioProject {
    const rows = Array.from({ length: count }, (_, index) => `${index + 1},${index}`);
    return pasted(['key,amount', ...rows].join('\n'));
  }

  it('swaps a table of 1,000 rows', () => {
    const result = applyOk(tallRows(1000), 'data.transpose', {});
    expect(result.project.source).toHaveLength(1);
    expect(Object.keys(result.project.source[0])).toHaveLength(1002);
  });

  it('refuses 1,001 rows, which would become that many columns', () => {
    expect(run(tallRows(1001), 'data.transpose', {})).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Swapping would make 1,001 columns. Studio swaps tables of up to 1,000 rows.',
    });
  });

  it('refuses when a recipe step reads a column the new headings lack, with that step’s sentence', () => {
    const step = {
      id: 'q1',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'Q1', op: 'equals', value: '10' }],
    } satisfies RecipeStep;
    const filtered = prepareProject(pasted(ITEMS), [step]);
    expect(run(filtered, 'data.transpose', {})).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Q1 is used by the recipe step “Filtered: Q1 = 10”. Remove that step first.',
    });
  });
});

describe('hidden columns through the header row and the swap', () => {
  const SECRETS = 'North,10,secret1\nSouth,20,secret2\nEast,30,secret3';

  /** A bar chart on the first two columns of `SECRETS` read as headings, with `secret1` hidden. */
  function hiddenSecrets(): StudioProject {
    const bar = applyOk(pasted(SECRETS), 'chartType.choose', {
      type: 'column',
      assignment: { labels: ['North'], values: ['10'] },
    }).project;
    return applyOk(bar, 'data.setColumnHidden', { column: 'secret1', hidden: true }).project;
  }

  /** The prepared rows without their identity. */
  function chartRows(project: StudioProject): Record<string, unknown>[] {
    return project.spec.data.map(({ _rowId: _id, ...row }) => row);
  }

  it('keeps a hidden column hidden, and out of the chart rows, when the header row is turned off and on again', () => {
    const start = hiddenSecrets();
    expect(start.columns?.secret1).toMatchObject({ hidden: true });
    expect(chartRows(start)).toEqual([
      { North: 'South', '10': 20 },
      { North: 'East', '10': 30 },
    ]);

    const off = applyOk(start, 'data.setHeaderRow', { on: false }).project;
    expect(off.columns?.['Column 3']).toMatchObject({ hidden: true });
    expect(off.columns?.['Column 1']?.hidden).toBeUndefined();
    expect(chartRows(off).map((row) => Object.keys(row).sort())).toEqual([
      ['Column 1', 'Column 2'],
      ['Column 1', 'Column 2'],
      ['Column 1', 'Column 2'],
    ]);
    expect(JSON.stringify(off.spec.data)).not.toContain('secret');

    const back = applyOk(off, 'data.setHeaderRow', { on: true }).project;
    expect(back.columns).toEqual(start.columns);
    expect(chartRows(back)).toEqual(chartRows(start));
  });

  it('refuses a swap while a column is hidden, and swaps once it is shown', () => {
    const bar = applyOk(pasted(ITEMS), 'chartType.choose', {
      type: 'column',
      assignment: { labels: ['item'], values: ['Q1'] },
    }).project;
    const start = applyOk(bar, 'data.setColumnHidden', { column: 'Q3', hidden: true }).project;
    expect(run(start, 'data.transpose', {})).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Show every hidden column before swapping rows and columns.',
    });
    const shown = applyOk(start, 'data.setColumnHidden', { column: 'Q3', hidden: false });
    expect(run(shown.project, 'data.transpose', {}).ok).toBe(true);
  });
});

it('gives transposed table columns the units recognized under their new headings', () => {
  const result = applyOk(
    pasted('Metric,East,West\nRate,92%,88%\nCost,$10,$20'),
    'data.transpose',
    {},
  );
  expect(result.label).toBe('Swap rows and columns');
  expect(cells(result.project)).toEqual([
    { Metric: 'East', Rate: 92, Cost: 10 },
    { Metric: 'West', Rate: 88, Cost: 20 },
  ]);
  expect(result.project.sourceColumns).toEqual([
    { key: 'Metric', label: 'Metric', priority: 1, sortable: true },
    { key: 'Rate', label: 'Rate', priority: 1, sortable: true, format: '.1f%' },
    { key: 'Cost', label: 'Cost', priority: 2, sortable: true, format: 'currency' },
  ]);
});

it('the header changes only the data and field bindings of a finished line', () => {
  const before = finishedLine();
  const chart = chartOf(before.spec);
  if (!chart) throw new Error('Expected a line chart');
  const changed = applyOk(before, 'data.setHeaderRow', { on: false }, { newId: counter('r') });
  const source = ['2018', '2019', '2020', '2021'].map((year, index) => ({
    _rowId: `r${index + 1}`,
    'Column 1': `${year}-01-01`,
    'Column 2': index || 5.5,
  }));
  const fields = {
    'Column 1': { type: 'date' },
    'Column 2': { type: 'number' },
    _rowId: { role: 'identity', type: 'text' },
  };
  const { x, y } = chart.encoding;
  const columns = {
    'Column 1': before.columns?.['2018-01-01'],
    'Column 2': before.columns?.['5.5'],
  };
  expect(changed).toEqual({
    ok: true,
    label: 'Read the first row as data',
    notice: "The chart's fields were chosen again for the new headings.",
    project: {
      ...before,
      source,
      columns,
      sourceColumns: before.sourceColumns?.map((column, index) => ({
        ...column,
        key: `Column ${index + 1}`,
        label: `Column ${index + 1}`,
      })),
      sourceFields: fields,
      sourceReading: { headerRow: false, transposed: false },
      spec: {
        ...chart,
        data: source,
        fields,
        encoding: {
          ...chart.encoding,
          x: { ...x, field: 'Column 1' },
          y: { ...y, field: 'Column 2' },
          tooltip: [
            { field: 'Column 1', type: 'temporal' },
            { field: 'Column 2', type: 'quantitative' },
          ],
        },
      },
    },
  });
});

it('names the table settings that no longer have a column after a swap', () => {
  const start = finishedTable();
  const changed = applyOk(start, 'data.transpose', {});
  // South and West are now the measures. Neither inherited setting for 5.5 belongs to them.
  expect([changed.label, changed.notice]).toEqual([
    'Swap rows and columns',
    "The chart's fields were chosen again for the new headings. Resets the 5.5 sort. Removes the column settings for “5.5”.",
  ]);
  expect(tableOf(changed.project.spec)?.columns).toEqual([
    { key: 'North', label: 'North', width: '125px', format: ',.1f', sortable: true, priority: 1 },
    { key: 'South', label: 'South', sortable: true, priority: 1 },
    { key: 'West', label: 'West', sortable: true, priority: 2 },
  ]);
});

it('a header toggle follows an individual bar color and reader columns by position', () => {
  const bars = applyOk(pasted('North,5.5\nSouth,6\nWest,4'), 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['North'], values: ['5.5'] },
  }).project;
  const colored = applyOk(bars, 'colors.setSeriesColor', {
    ref: 'series:South',
    color: '#f80',
    preserveOthers: true,
  }).project;
  const published = applyOk(colored, 'published.setColumns', { columns: ['North', '5.5'] }).project;
  const ready = applyOk(published, 'published.setGetTheData', { columns: ['5.5'] }).project;
  const changed = applyOk(ready, 'data.setHeaderRow', { on: false });
  expect([
    changed.label,
    changed.notice,
    changed.project.published,
    chartOf(changed.project.spec)?.encoding.color,
  ]).toEqual([
    'Read the first row as data',
    "The chart's fields were chosen again for the new headings.",
    { columns: ['Column 1', 'Column 2'], getTheData: ['Column 2'] },
    { condition: [{ test: { field: 'Column 1', equal: 'South' }, value: '#ff8800' }] },
  ]);
});
