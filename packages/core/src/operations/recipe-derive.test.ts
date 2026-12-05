/** Derive operations through the registry, preparation, refusals and named undo history. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { after } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { ProjectFormatError } from '../errors';
import { recordOperation, undoHistory, undoLabel } from '../history';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { DeriveTransform, RecipeStep } from '../recipe/types';
import { chartOf } from '../spec-kind';
import { operations } from './registry';
import { OperationInputError, OperationRefusedError } from './types';

const rows = [
  { Date: '2024-01-01', Region: 'West', Rate: 10, Cost: 2 },
  { Date: '2024-02-01', Region: 'West', Rate: 30, Cost: 6 },
  { Date: '2024-03-01', Region: 'East', Rate: 20, Cost: 4 },
];
const table = newProject({
  type: 'table',
  data: rows,
  columns: Object.keys(rows[0]).map((key) => ({ key })),
});
const calculation: DeriveTransform = {
  calculate: { op: '-', field: 'Rate', field2: 'Cost' },
  as: 'Margin',
};
const first: RecipeStep = { id: 'first', owner: 'data', kind: 'derive', transform: calculation };
const sorted: RecipeStep = {
  id: 'sort',
  owner: 'data',
  kind: 'sort',
  by: [{ column: 'Margin', direction: 'descending' }],
};

/** Assert the complete operation result and the history entry used by Undo. */
function expectDerived(
  start: StudioProject,
  transform: DeriveTransform,
  recipe: RecipeStep[],
  data: DataRow[],
  label: string,
  options: { id?: string; notice?: string } = {},
): StudioProject {
  const result = run(start, 'recipe.derive', {
    transform,
    ...(options.id === undefined ? {} : { id: options.id }),
  });
  const project = prepareProject(start, recipe);
  expect(project.spec.data).toEqual(data);
  expect(result).toEqual({
    ok: true,
    project,
    label,
    ...(options.notice === undefined ? {} : { notice: options.notice }),
  });
  if (!result.ok) throw new Error(result.message);
  const history = recordOperation(
    { past: [], present: start, future: [] },
    result.project,
    result.label,
  );
  expect(undoLabel(history)).toBe(label);
  expect(undoHistory(history)).toEqual({ past: [], present: start, future: [{ project, label }] });
  return result.project;
}

it.each<[string, DeriveTransform, string, DataRow[]]>([
  [
    'calculate',
    calculation,
    'Margin = Rate − Cost',
    rows.map((row, index) => ({ ...row, Margin: [8, 24, 16][index] })),
  ],
  [
    'running total',
    {
      window: [{ op: 'cumsum', field: 'Rate', as: 'Running' }],
      sort: [{ field: 'Date' }],
      groupby: ['Region'],
    },
    'running total of Rate by Region',
    rows.map((row, index) => ({ ...row, Running: [10, 40, 20][index] })),
  ],
  [
    'framed rolling mean',
    {
      window: [{ op: 'mean', field: 'Rate', as: 'Rolling' }],
      sort: [{ field: 'Date' }],
      frame: [-1, 0],
    },
    '2-row rolling mean of Rate',
    rows.map((row, index) => ({ ...row, Rolling: [10, 20, 25][index] })),
  ],
  [
    'joinaggregate',
    { joinaggregate: [{ op: 'sum', field: 'Rate', as: 'Total' }], groupby: ['Region'] },
    'sum of Rate by Region',
    rows.map((row, index) => ({ ...row, Total: [40, 40, 20][index] })),
  ],
  [
    'bin',
    { bin: { step: 10, extent: [0, 40], nice: false }, field: 'Rate', as: ['Start', 'End'] },
    'Rate in bins of 10',
    rows.map((row) => ({ ...row, Start: row.Rate, End: row.Rate + 10 })),
  ],
])('adds %s with its whole recipe, rows and undo label', (_kind, transform, text, data) => {
  const before = structuredClone(table);
  expectDerived(
    table,
    transform,
    [{ id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    data,
    `Add the step “Derived: ${text}”`,
  );
  expect(table).toEqual(before);
});

it('calculates a share from an earlier joinaggregate output', () => {
  const total: RecipeStep = {
    id: 'total',
    owner: 'data',
    kind: 'derive',
    transform: { joinaggregate: [{ op: 'sum', field: 'Rate', as: 'Total' }], groupby: ['Region'] },
  };
  const start = prepareProject(table, [total]);
  const transform: DeriveTransform = {
    calculate: { op: '/', field: 'Rate', field2: 'Total' },
    as: 'Share',
  };
  expectDerived(
    start,
    transform,
    [total, { id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    rows.map((row, index) => ({
      ...row,
      Total: [40, 40, 20][index],
      Share: [0.25, 0.75, 1][index],
    })),
    'Add the step “Derived: Share = Rate ÷ Total”',
  );
});

it('appends after a tail sort so its running total uses the sorted rows', () => {
  const start = prepareProject(table, [first, sorted]);
  const transform: DeriveTransform = {
    window: [{ op: 'cumsum', field: 'Margin', as: 'Running' }],
    sort: [],
  };
  expectDerived(
    start,
    transform,
    [first, sorted, { id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    [
      { ...rows[1], Margin: 24, Running: 24 },
      { ...rows[2], Margin: 16, Running: 40 },
      { ...rows[0], Margin: 8, Running: 48 },
    ],
    'Add the step “Derived: running total of Margin”',
  );
});

it('edits the transform in place with the same id and recalculates later steps', () => {
  const start = prepareProject(table, [first, sorted]);
  const transform: DeriveTransform = {
    calculate: { op: '-', field: 'Cost', field2: 'Rate' },
    as: 'Margin',
  };
  expectDerived(
    start,
    transform,
    [{ ...first, transform }, sorted],
    [
      { ...rows[0], Margin: -8 },
      { ...rows[2], Margin: -16 },
      { ...rows[1], Margin: -24 },
    ],
    'Edit the step “Derived: Margin = Cost − Rate”',
    { id: 'first' },
  );
});

it('keeps a chart encoding that reads the edited derived column', () => {
  const prepared = prepareProject(table, [first]);
  const chosen = run(prepared, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Margin'] },
  });
  if (!chosen.ok) throw new Error(chosen.message);
  const transform: DeriveTransform = {
    calculate: { op: '+', field: 'Rate', value: 1 },
    as: 'Margin',
  };
  const result = expectDerived(
    chosen.project,
    transform,
    [{ ...first, transform }],
    rows.map((row) => ({ ...row, Margin: row.Rate + 1 })),
    'Edit the step “Derived: Margin = Rate + 1”',
    { id: 'first' },
  );
  expect(chartOf(result.spec)?.encoding.y).toEqual({
    field: 'Margin',
    type: 'quantitative',
  });
});

it.each([
  ['gone', table],
  ['sort', prepareProject(table, [first, sorted])],
])('refuses id %s when it does not name a derive step', (id, start) => {
  const input = { id, transform: calculation };
  expect(() =>
    operations['recipe.derive'].run(start, input, { now: () => 0, newId: () => 'unused' }),
  ).toThrow(new OperationRefusedError(`There is no derived step “${id}” in the recipe.`));
  const result = run(start, 'recipe.derive', input);
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(OperationRefusedError);
  expect(result).toEqual({
    ok: false,
    reason: 'refused',
    message: `There is no derived step “${id}” in the recipe.`,
  });
});

it('refuses reading a hidden column before preparation even when the output name is taken', () => {
  const chart = after(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Cost'] },
  });
  const start = after(chart, 'data.setColumnHidden', { column: 'Rate', hidden: true });
  const input = { transform: { calculate: { op: '+', field: 'Rate', value: 1 }, as: 'Cost' } };
  const message = 'Rate is hidden. Show it before deriving from it.';
  expect(() =>
    operations['recipe.derive'].run(start, input, { now: () => 0, newId: () => 'unused' }),
  ).toThrow(new OperationRefusedError(message));
  const result = run(start, 'recipe.derive', input);
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(OperationRefusedError);
  expect(result).toEqual({ ok: false, reason: 'refused', message });
});

it.each<[DeriveTransform, string]>([
  [
    { calculate: { op: '+', field: 'Missing', value: 1 }, as: 'More' },
    'Missing is missing. Derived steps read only columns that exist at their place in the recipe.',
  ],
  [{ ...calculation, as: 'Rate' }, 'Rate is already a column. Choose another name.'],
  [
    { bin: true, field: 'Rate', as: ['Bound', 'Bound'] },
    'Bound is already a column. Choose another name.',
  ],
  [
    { calculate: { op: 'abs', field: 'Region' }, as: 'More' },
    'Region must be a number column for this derived step.',
  ],
  [
    { downsample: { points: 3, x: 'Region', y: 'Rate' } },
    'Region must be a number or date column for this derived step.',
  ],
])('surfaces preparation refusal for %j without replacing its sentence', (transform, message) => {
  expect(() =>
    operations['recipe.derive'].run(table, { transform }, { now: () => 0, newId: () => 'unused' }),
  ).toThrow(new ProjectFormatError(message));
  const result = run(table, 'recipe.derive', { transform });
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(ProjectFormatError);
  expect(result).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});

it.each<[unknown, string]>([
  [null, '“input” must be an object.'],
  [{ id: 4, transform: calculation }, '“id” must be text.'],
  [{ transform: null }, '“transform” must be an object.'],
  [{}, '“transform” must be an object.'],
  [
    { transform: { calculate: { op: '+', field: 'Rate', value: 'two' }, as: 'More' } },
    '“transform.calculate.value” must be a finite number.',
  ],
  [
    { transform: { filter: { field: 'Rate', gt: 0 } } },
    '“transform” has unsupported transform key “filter”. Allowed keys: calculate, window, joinaggregate, bin, downsample.',
  ],
  [{ transform: calculation, owner: 'columns' }, '“owner” is not supported; received "columns".'],
])('refuses malformed input %j with its exact input error', (input, message) => {
  expect(() => operations['recipe.derive'].parse(input)).toThrow(new OperationInputError(message));
  const result = run(table, 'recipe.derive', input);
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(OperationInputError);
  expect(result).toEqual({ ok: false, reason: 'input', message });
});

it('parses only the optional id and the supported transform', () => {
  expect(operations['recipe.derive'].parse({ id: '', transform: calculation })).toEqual({
    id: '',
    transform: calculation,
  });
  expect(operations['recipe.derive'].parse({ transform: calculation })).toEqual({
    transform: calculation,
  });
});

it('allows an unread hidden column and a similar untaken output name', () => {
  const chart = after(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Rate'] },
  });
  const start = after(chart, 'data.setColumnHidden', { column: 'Cost', hidden: true });
  const transform: DeriveTransform = {
    calculate: { op: '+', field: 'Rate', value: 1 },
    as: 'Rates',
  };
  expectDerived(
    start,
    transform,
    [{ id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    start.spec.data.map((row) => ({ ...row, Rates: Number(row.Rate) + 1 })),
    'Add the step “Derived: Rates = Rate + 1”',
  );
});

const retained = [
  0, 2, 6, 8, 15, 17, 20, 25, 30, 33, 35, 40, 44, 49, 51, 54, 60, 64, 67, 69, 73, 78, 83, 85, 88,
  92, 98, 101, 103, 109, 112, 117, 119, 122, 126, 133, 136, 140, 141, 145, 152, 153, 157, 160, 167,
  170, 174, 176, 181, 186, 187, 193, 194, 201, 204, 206, 212, 216, 220, 221, 228, 230, 235, 238,
  241, 244, 248, 254, 255, 260, 265, 269, 272, 277, 278, 284, 288, 289, 294, 300, 304, 306, 308,
  313, 319, 322, 324, 328, 332, 338, 340, 344, 349, 353, 356, 358, 362, 368, 372, 374, 380, 381,
  387, 390, 392, 397, 400, 406, 408, 412, 416, 422, 425, 426, 433, 434, 441, 442, 446, 452, 456,
  459, 462, 464, 469, 475, 476, 481, 484, 490, 493, 496, 500, 505, 509, 510, 517, 518, 524, 527,
  529, 534, 538, 543, 544, 548, 553, 558, 561, 565, 568, 572, 577, 578, 582, 589, 593, 595, 600,
  602, 608, 611, 613, 616, 620, 627, 629, 632, 637, 642, 645, 647, 652, 656, 661, 663, 666, 673,
  676, 679, 681, 685, 690, 695, 697, 700, 704, 711, 714, 716, 721, 724, 730, 731, 734, 738, 745,
  748, 752, 756, 758, 764, 765, 769, 772, 779, 782, 786, 788, 793, 798, 799, 805, 808, 813, 816,
  818, 824, 828, 832, 833, 840, 842, 847, 850, 853, 856, 860, 866, 867, 872, 877, 882, 884, 889,
  890, 897, 900, 902, 908, 909, 916, 918, 922, 925, 931, 934, 936, 940, 944,
];

const monthly = Array.from({ length: 945 }, (_, index) => ({
  _rowId: `m${index}`,
  Date: new Date(Date.UTC(1940 + Math.floor(index / 12), index % 12, 1)).toISOString().slice(0, 10),
  Revenue: (index % 17) + 20,
  Cost: (index % 5) + 3,
}));
const monthlyProject = newProject({
  type: 'table',
  data: monthly,
  columns: Object.keys(monthly[0]).map((key) => ({ key })),
});
const thin: RecipeStep = {
  id: 'thin',
  owner: 'data',
  kind: 'derive',
  transform: { downsample: { points: 250, x: 'Date', y: 'Revenue' } },
};

it('thins the 945 monthly rows to the exact 250 selected rows and reports before then after', () => {
  expectDerived(
    monthlyProject,
    thin.transform,
    [{ ...thin, id: 'phase-3-id' }],
    retained.map((index) => monthly[index]),
    'Add the step “Derived: thinned to 250 points”',
    { notice: '945 → 250 prepared rows' },
  );
});

it('reports an increased count when editing thinning to keep every source row', () => {
  const start = prepareProject(monthlyProject, [thin]);
  const transform: DeriveTransform = { downsample: { points: 945, x: 'Date', y: 'Revenue' } };
  expectDerived(
    start,
    transform,
    [{ ...thin, transform }],
    monthly,
    'Edit the step “Derived: thinned to 945 points”',
    { id: 'thin', notice: '250 → 945 prepared rows' },
  );
});

it('omits the notice when thinning keeps every prepared row', () => {
  const transform: DeriveTransform = { downsample: { points: 3, x: 'Date', y: 'Rate' } };
  expectDerived(
    table,
    transform,
    [{ id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    rows,
    'Add the step “Derived: thinned to 3 points”',
  );
});

it('formats thousands in the prepared row notice', () => {
  const data = Array.from({ length: 1001 }, (_, Index) => ({ Index, Rate: 10 }));
  const start = newProject({ type: 'table', data, columns: [{ key: 'Index' }, { key: 'Rate' }] });
  const transform: DeriveTransform = { downsample: { points: 3, x: 'Index', y: 'Rate' } };
  expectDerived(
    start,
    transform,
    [{ id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    [data[0], data[1], data[1000]],
    'Add the step “Derived: thinned to 3 points”',
    { notice: '1,001 → 3 prepared rows' },
  );
});

it('makes a newly derived column available to chart encodings', () => {
  const derived = after(table, 'recipe.derive', { transform: calculation });
  const result = after(derived, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Margin'] },
  });
  expect(chartOf(result.spec)?.encoding.y).toEqual({ field: 'Margin', type: 'quantitative' });
  expect(result.spec.data).toEqual(
    rows.map((row, index) => ({ ...row, Margin: [8, 24, 16][index] })),
  );
  expect(result.recipe).toEqual([{ ...first, id: 'phase-3-id' }]);
});

it('refuses changing an output name used by the chart before preparation', () => {
  const derived = prepareProject(table, [first]);
  const chart = after(derived, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Margin'] },
  });
  const input = { id: 'first', transform: { ...calculation, as: 'Rate' } };
  const result = run(chart, 'recipe.derive', input);
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(OperationRefusedError);
  expect(result).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Margin is used by the chart. Keep the name, or choose another field first.',
  });
});

it('allows renaming a derived output the chart does not encode', () => {
  const chart = after(prepareProject(table, [first]), 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Rate'] },
  });
  const transform: DeriveTransform = { ...calculation, as: 'Profit' };
  expectDerived(
    chart,
    transform,
    [{ ...first, transform }],
    rows.map((row, index) => ({ ...row, Profit: [8, 24, 16][index] })),
    'Edit the step “Derived: Profit = Rate − Cost”',
    { id: 'first' },
  );
});

it.each([
  ['', 'Name the new column.'],
  [' ', 'Name the new column.'],
  ['__proto__', 'Choose another name for the new column.'],
])('refuses invalid output name %j through the operation', (name, message) => {
  const result = run(table, 'recipe.derive', { transform: { ...calculation, as: name } });
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(ProjectFormatError);
  expect(result).toEqual({ ok: false, reason: 'refused', message });
});

/** A chart holding d after the source loses Cost, with an optional later step to edit. */
function brokenDeriveChart(withLater = false): StudioProject {
  const later: RecipeStep = {
    id: 'later',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: 'abs', field: 'Rate' }, as: 'More' },
  };
  const prepared = prepareProject(table, [{ ...first, id: 'd' }, ...(withLater ? [later] : [])]);
  const chart = after(prepared, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Rate'] },
  });
  return after(chart, 'data.replaceData', {
    imported: {
      rows: rows.map(({ Cost: _cost, ...row }, index) => ({ ...row, _rowId: `r${index}` })),
      fields: { Date: 'date', Region: 'text', Rate: 'number' },
      key: '_rowId',
    },
    mapping: {},
  });
}

it.each<[string, boolean, DeriveTransform, string]>([
  [
    'new numeric read',
    false,
    { calculate: { op: 'abs', field: 'Region' }, as: 'More' },
    'Region must be a number column for this derived step.',
  ],
  [
    'new taken name',
    false,
    { calculate: { op: 'abs', field: 'Rate' }, as: 'Rate' },
    'Rate is already a column. Choose another name.',
  ],
  [
    'edited numeric read',
    true,
    { calculate: { op: 'abs', field: 'Region' }, as: 'More' },
    'Region must be a number column for this derived step.',
  ],
  [
    'edited taken name',
    true,
    { calculate: { op: 'abs', field: 'Rate' }, as: 'Rate' },
    'Rate is already a column. Choose another name.',
  ],
])('checks the %s while a held derive step lacks Cost', (_name, edit, transform, message) => {
  const start = brokenDeriveChart(edit);
  const result = run(start, 'recipe.derive', { transform, ...(edit ? { id: 'later' } : {}) });
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(ProjectFormatError);
  expect(result).toEqual({ ok: false, reason: 'refused', message });
});

it('records a valid derive beside a held broken step and keeps last good rows', () => {
  const start = brokenDeriveChart();
  const transform: DeriveTransform = { calculate: { op: 'abs', field: 'Rate' }, as: 'More' };
  expectDerived(
    start,
    transform,
    [...start.recipe, { id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    rows.map(({ Cost: _cost, ...row }, index) => ({ ...row, Margin: [8, 24, 16][index] })),
    'Add the step “Derived: More = abs(Rate)”',
  );
});
