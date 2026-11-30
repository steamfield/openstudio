/** Regressions for table-wide operations found in review. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { newProject, updateSpec } from '../project';

const twoPriceColumns: TableSpec = {
  type: 'table',
  data: [
    { ticker: 'AAPL', price: 189.84 },
    { ticker: 'MSFT', price: 378.91 },
  ],
  columns: [
    { key: 'ticker', label: 'Ticker' },
    { key: 'price', label: 'Price' },
    { key: 'price', label: 'Price again' },
  ],
};

it('sorts by a field that two columns show, named by the first heading', () => {
  const project = newProject(twoPriceColumns);
  expectEdit(
    project,
    { name: 'table.setSort', input: { column: 'price', direction: 'desc' } },
    updateSpec(project, { ...twoPriceColumns, sort: { column: 'price', direction: 'desc' } }),
    'Sort the table by Price, descending',
  );
});

it.each([
  [{ direction: 'asc' }],
  [{ column: 5, direction: 'asc' }],
])('says null means data order when the sort column is missing or not text (%o)', (input) => {
  expect(run(newProject(twoPriceColumns), 'table.setSort', input)).toMatchObject({
    ok: false,
    reason: 'input',
    message: '“column” must be a shown column’s field, or null for data order.',
  });
});
