/** Derive operations: the prepared-row notice when thinning, and chart encodings that read derived outputs. */
import { expect, it } from 'vitest';
import { after } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { ProjectFormatError } from '../errors';
import { newProject, prepareProject } from '../project';
import type { DeriveTransform, RecipeStep } from '../recipe/types';
import { chartOf } from '../spec-kind';
import { calculation, expectDerived, first, rows, table } from './recipe-derive.test-support';
import { OperationRefusedError } from './types';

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
