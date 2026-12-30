/** Compute tool: folds and groups over private rows are refused unless the result stays aggregate. */
import { expect, it } from 'vitest';
import { withRows } from '../../test/assistant-fixtures';
import { OperationInputError, RowsWithheldError } from '../operations/types';
import { computeRows } from './compute';

it.each([{ fold: ['Visits', 'Visits'] }, { fold: ['Visits', 'Other'] }])(
  'refuses folding $fold before the first private aggregate',
  ({ fold }) => {
    const project = withRows([
      { Month: 'A', Visits: 7, Other: 9 },
      { Month: 'B', Visits: 11, Other: 13 },
    ]);
    const compute = () =>
      computeRows(
        project,
        {
          transforms: [
            { fold },
            { aggregate: [{ op: 'mean', field: 'value', as: 'mean' }], groupby: ['Month'] },
          ],
        },
        { sendRows: false },
      );
    expect(compute).toThrow(OperationInputError);
    expect(compute).toThrow(RowsWithheldError);
    expect(compute).toThrow(
      'Rows are not sent for this chart, so fold must follow the first aggregate step.',
    );
  },
);

it('refuses singleton groups without overflowing the stack on large tables', () => {
  const project = withRows(
    Array.from({ length: 150_000 }, (_, i) => ({ Month: String(i), Visits: i })),
  );
  const compute = () =>
    computeRows(
      project,
      {
        transforms: [
          { aggregate: [{ op: 'mean', field: 'Visits', as: 'mean' }], groupby: ['Month'] },
        ],
      },
      { sendRows: false },
    );
  expect(compute).toThrow(RowsWithheldError);
  expect(compute).toThrowError(
    new RowsWithheldError(
      'Rows are not sent for this chart, so each group must combine at least two rows. Group by fewer columns.',
    ),
  );
});

it('allows folding aggregate results while source rows stay private', () => {
  expect(
    computeRows(
      withRows([
        { Month: 'A', Visits: 2 },
        { Month: 'B', Visits: 4 },
      ]),
      {
        transforms: [
          { aggregate: [{ op: 'mean', field: 'Visits', as: 'mean' }], groupby: [] },
          { fold: ['mean'] },
        ],
      },
      { sendRows: false },
    ),
  ).toEqual({
    columns: ['key', 'value'],
    rows: [{ key: 'mean', value: 3 }],
    totalRows: 1,
    truncated: false,
    sources: { key: 'Visits', value: 'Visits' },
  });
});

const visits = withRows([
  { Month: 'A', Visits: 80 },
  { Month: 'B', Visits: 100 },
  { Month: 'C', Visits: 40 },
  { Month: 'D', Visits: 0 },
]);
const total = { aggregate: [{ op: 'sum' as const, field: 'Visits', as: 'Visits' }], groupby: [] };
const privateRows = { sendRows: false };

it('blocks exactly one omitted row across all filters before the first aggregate', () => {
  const aboveZero = { filter: { field: 'Visits', gt: 0 } };
  const belowHundred = { filter: { field: 'Visits', lt: 100 } };
  const summary = (Visits: number) => ({
    columns: ['Visits'],
    rows: [{ Visits }],
    totalRows: 1,
    truncated: false,
    sources: { Visits: 'Visits' },
  });
  for (const [filters, sum] of [
    [[{ filter: { field: 'Visits', gte: 0 } }], 220],
    [[{ filter: { field: 'Visits', gt: 40 } }], 180],
    [[aboveZero, belowHundred], 120],
  ] as const) {
    expect(computeRows(visits, { transforms: [...filters, total] }, privateRows)).toEqual(
      summary(sum),
    );
  }
  const input = { transforms: [belowHundred, total] };
  expect(computeRows(visits, input, { sendRows: true })).toEqual(summary(120));
  expect(() => computeRows(visits, input, privateRows)).toThrowError(
    new RowsWithheldError(
      'Rows are not sent for this chart, so filters cannot leave out exactly one row before the first aggregate step.',
    ),
  );
});

it('checks usable numbers in every field of every group, including null partners', () => {
  const rows = [
    { Month: 'Jan', Group: 'A', Visits: 80, Other: '12' },
    { Month: 'Feb', Group: 'A', Visits: 100, Other: 0 },
    { Month: 'Mar', Group: 'B', Visits: 40, Other: null },
    { Month: 'Apr', Group: 'B', Visits: 0, Other: null },
  ];
  const project = withRows(rows);
  const aggregate = [
    { op: 'sum' as const, field: 'Visits', as: 'sum' },
    { op: 'mean' as const, field: 'Other', as: 'mean' },
    { op: 'count' as const, field: 'Other', as: 'n' },
    { op: 'distinct' as const, field: 'Other', as: 'unique' },
  ];
  const input = { transforms: [{ aggregate, groupby: ['Group'] }] };
  expect(computeRows(project, input, privateRows)).toEqual({
    columns: ['Group', 'sum', 'mean', 'n', 'unique'],
    rows: [
      { Group: 'A', sum: 180, mean: 6, n: 2, unique: 2 },
      { Group: 'B', sum: 40, mean: null, n: 2, unique: 1 },
    ],
    sources: { sum: 'Visits', mean: 'Other' },
    totalRows: 2,
    truncated: false,
  });
  const sparse = withRows(rows.map((row, i) => (i === 2 ? { ...row, Other: 40 } : row)));
  expect(() => computeRows(sparse, input, privateRows)).toThrowError(
    new RowsWithheldError(
      'Rows are not sent for this chart, so a group cannot use just one number from “Other”. Group by fewer columns.',
    ),
  );
});

it.each([
  {
    name: 'window',
    step: { window: [{ op: 'first_value' as const, field: 'Visits', as: 'first' }], sort: [] },
    extra: { first: 220 },
    sources: { first: 'Visits' },
  },
  {
    name: 'joinaggregate',
    step: { joinaggregate: [{ op: 'mean' as const, field: 'Visits', as: 'mean' }] },
    extra: { mean: 220 },
    sources: { mean: 'Visits' },
  },
  {
    name: 'downsample',
    step: { downsample: { x: 'Visits', y: 'Visits', points: 3 } },
    extra: {},
    sources: {},
  },
])('allows $name only after the first private aggregate', ({ name, step, extra, sources }) => {
  expect(computeRows(visits, { transforms: [total, step] }, privateRows)).toEqual({
    columns: ['Visits', ...Object.keys(extra)],
    rows: [{ Visits: 220, ...extra }],
    sources: { Visits: 'Visits', ...sources },
    totalRows: 1,
    truncated: false,
  });
  expect(() => computeRows(visits, { transforms: [step, total] }, privateRows)).toThrowError(
    new RowsWithheldError(
      `Rows are not sent for this chart, so ${name} must follow the first aggregate step.`,
    ),
  );
});

it('reports a bad filter column before deciding whether a detail request needs rows', () => {
  const input = { transforms: [{ filter: { field: 'Missing', equal: 'East' } }] };
  expect(() => computeRows(visits, input, privateRows)).toThrowError(
    new OperationInputError(
      '“transforms[0].filter.field” names unknown column “Missing”. Available columns: Month, Visits.',
    ),
  );
});

it('only a detail request with two or more matching rows can retry with an aggregate', () => {
  for (const [threshold, canRetryWithAggregate] of [
    [100, false],
    [80, false],
    [40, true],
  ] as const) {
    const transforms = [{ filter: { field: 'Visits', gt: threshold } }];
    expect(() => computeRows(visits, { transforms }, privateRows)).toThrow(
      expect.objectContaining({
        canRetryWithAggregate,
        message:
          'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.',
      }),
    );
  }
});
