/** The phone layout and column priorities a new table starts with. */
import type { DataRow, TableSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { withStartingLayout } from './starting-layout';

const LONG_WORD = 'https://www.example.org/reports/annual-review-2024-final.pdf';
const PAGE_SIZE = 10;

/** The layout and priorities `data` starts with, ten rows to a page. */
function startFor(data: DataRow[], pins: Partial<Pick<TableSpec, 'columns' | 'pagination'>> = {}) {
  const table = withStartingLayout(
    tableSpec(data, { pagination: { pageSize: PAGE_SIZE }, ...pins }),
  );
  return { layout: table.mobileLayout, priorities: table.columns.map((column) => column.priority) };
}

const place = { City: 'Lima', Size: 12 };

it.each([
  ['one column that fits', [{ City: 'Lima' }], 'scroll', [1]],
  ['two columns that fit', [place], 'scroll', [1, 1]],
  ['three columns that fit', [{ ...place, Rank: 1 }], 'scroll', [1, 1, 2]],
  [
    'more columns than fit',
    [{ ...place, Rank: 1, Region: 'Coast', Country: 'Peru', Visits: 9 }],
    'priority',
    [1, 1, 2, 2, 2, 2],
  ],
  ['a cell too wide for a phone', [place, { ...place, City: LONG_WORD }], 'priority', [1, 1]],
  ['a heading too wide for a phone', [{ [LONG_WORD]: 1 }], 'priority', [1]],
] as const)('starts a table with %s', (_kind, data, layout, priorities) => {
  expect(startFor([...data])).toEqual({ layout, priorities });
});

it.each([
  ['columns', [{}], []],
  ['rows', [], [{ key: 'City' }]],
])('does not count a table with no %s as fitting', (_missing, data, columns) => {
  expect(startFor(data, { columns }).layout).toBe('priority');
});

it('measures a cell at the width its format gives it', () => {
  const data = [{ ...place, Rate: 1.5, Share: 2.5 }];
  const columns = (format: string) =>
    Object.keys(data[0]).map((key) => ({ key, ...(key === 'Share' && { format }) }));
  expect([
    startFor(data, { columns: columns(',.1f') }).layout,
    startFor(data, { columns: columns(',.20f') }).layout,
  ]).toEqual(['scroll', 'priority']);
});

it.each([
  ['its first page', { pageSize: PAGE_SIZE }, PAGE_SIZE],
  ['the first 25 rows, when no page size is set,', true, 25],
])('reads only %s of 20,000 rows', (_rows, pagination, firstPage) => {
  const unread = {
    get City(): string {
      throw new Error('A row past the first page was read.');
    },
  };
  const table: TableSpec = {
    type: 'table',
    pagination,
    columns: [{ key: 'City' }],
    data: Array.from({ length: 20_000 }, (_, index) => (index < firstPage ? place : unread)),
  };
  expect(withStartingLayout(table).mobileLayout).toBe('scroll');
});
