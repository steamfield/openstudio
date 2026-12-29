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
    new OperationInputError(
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
