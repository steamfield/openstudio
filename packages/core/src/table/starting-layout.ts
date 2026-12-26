/** The phone layout and column priorities a new table starts with. Pure. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { overflowsPhone } from './phone-fit';

/** How many columns a phone shows before a row is opened, when they do not all fit. */
const LEADING_COLUMNS = 2;

/** The rows measured when the table does not say how long its page is, as the engine pages it. */
const DEFAULT_PAGE_SIZE = 25;

/** The rows a reader sees first, which are the only ones measured. */
function firstPage({ data, pagination }: TableSpec): TableSpec['data'] {
  const pageSize = typeof pagination === 'object' ? pagination.pageSize : DEFAULT_PAGE_SIZE;
  return data.slice(0, pageSize);
}

/**
 * Whether every column fits a phone without scrolling. A table with no columns or no rows has
 * nothing to measure yet, so it does not count as fitting.
 */
function fitsPhone(table: TableSpec): boolean {
  if (!table.columns.length || !table.data.length) return false;
  return !overflowsPhone({ ...table, mobileLayout: 'scroll', data: firstPage(table) });
}

/**
 * `table` in the phone layout that suits its columns: `scroll`, which shows them all, when they
 * fit the phone width, else `priority` with the first two shown. The priorities are set either
 * way, so an author who changes the layout still starts from two columns. Give the columns their
 * formats first, since a format changes how wide a cell is.
 */
export function withStartingLayout(table: TableSpec): TableSpec {
  return {
    ...table,
    mobileLayout: fitsPhone(table) ? 'scroll' : 'priority',
    columns: table.columns.map((column, index) => ({
      ...column,
      priority: index < LEADING_COLUMNS ? 1 : 2,
    })),
  };
}
