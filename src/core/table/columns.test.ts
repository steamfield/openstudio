/** Shown and hidden fields, and moving, showing and hiding table columns. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { ratesTable } from '../../test/fixtures/phase-3-projects';
import type { ColumnMeta, StoredTableColumn } from '../project-format/types';
import { moveColumn, tableFields, withColumnHidden, withColumnShown } from './columns';

/** The stock sample: six columns over data that also holds a `flows` field no column shows. */
function stockTable(): TableSpec {
  const spec = referencePatterns.find(({ id }) => id === 'table')?.spec;
  if (!spec || !('type' in spec) || spec.type !== 'table')
    throw new Error('The stock table sample is missing from the reference patterns.');
  return spec;
}

const stock = stockTable();
const byKey = Object.fromEntries(stock.columns.map((column) => [column.key, column]));

/** The stock table with its columns in `order`, by key. */
function stockInOrder(order: string[]): TableSpec {
  return { ...stock, columns: order.map((key) => byKey[key]) };
}

/** The rates table with a second column for Rate, headed "Change rate". */
const repeatedRate: TableSpec = {
  ...ratesTable,
  columns: [...ratesTable.columns, { key: 'Rate', label: 'Change rate' }],
};

describe('tableFields', () => {
  it('lists the shown columns in order, then the data fields no column shows', () => {
    expect(tableFields(stock)).toEqual([
      { field: 'ticker', heading: 'Ticker', index: 0 },
      { field: 'name', heading: 'Company', index: 1 },
      { field: 'price', heading: 'Price', index: 2 },
      { field: 'ytdChange', heading: 'YTD change (%)', index: 3 },
      { field: 'sector', heading: 'Sector', index: 4 },
      { field: 'trend', heading: 'Recent trend', index: 5 },
      { field: 'flows', heading: 'flows', index: null },
    ]);
  });

  it('lists hidden fields in data order, headed by kept settings, then the field label, then the key', () => {
    const spec = stockInOrder(['ticker', 'name', 'ytdChange', 'trend']);
    const columns: Record<string, ColumnMeta> = {
      sector: { tableColumn: { label: 'Sector', priority: 2 } },
    };
    expect(tableFields(spec, columns)).toEqual([
      { field: 'ticker', heading: 'Ticker', index: 0 },
      { field: 'name', heading: 'Company', index: 1 },
      { field: 'ytdChange', heading: 'YTD change (%)', index: 2 },
      { field: 'trend', heading: 'Recent trend', index: 3 },
      { field: 'sector', heading: 'Sector', index: null },
      { field: 'price', heading: 'Price', index: null },
      { field: 'flows', heading: 'flows', index: null },
    ]);
  });

  it('lists each of two columns for one field at its own index', () => {
    expect(tableFields(repeatedRate)).toEqual([
      { field: 'Year', heading: 'Year', index: 0 },
      { field: 'Rate', heading: 'Rate', index: 1 },
      { field: 'Rate', heading: 'Change rate', index: 2 },
      { field: 'Revenue', heading: 'Revenue', index: null },
      { field: 'Region', heading: 'Region', index: null },
      { field: 'Company', heading: 'Company', index: null },
    ]);
  });
});

describe('moveColumn', () => {
  it.each<[number, string[]]>([
    [0, ['price', 'ticker', 'name', 'ytdChange', 'sector', 'trend']],
    [1, ['ticker', 'price', 'name', 'ytdChange', 'sector', 'trend']],
    [3, ['ticker', 'name', 'ytdChange', 'price', 'sector', 'trend']],
    [4, ['ticker', 'name', 'ytdChange', 'sector', 'price', 'trend']],
    [5, ['ticker', 'name', 'ytdChange', 'sector', 'trend', 'price']],
  ])('moves Price to index %i and keeps the other columns in order', (to, order) => {
    expect(moveColumn(stock, 2, to)).toEqual(stockInOrder(order));
  });

  it('moves the last column first', () => {
    expect(moveColumn(stock, 5, 0)).toEqual(
      stockInOrder(['trend', 'ticker', 'name', 'price', 'ytdChange', 'sector']),
    );
  });

  it('returns the spec itself for a move to the same index', () => {
    expect(moveColumn(stock, 2, 2)).toBe(stock);
  });

  it('throws for an index past the last column', () => {
    expect(() => moveColumn(stock, 2, 6)).toThrow(RangeError);
  });
});

describe('withColumnShown', () => {
  it('appends a never-configured field with the composeTable defaults, headed by its key', () => {
    expect(withColumnShown(stock, 'flows')).toEqual({
      ...stock,
      columns: [...stock.columns, { key: 'flows', label: 'flows', sortable: true, priority: 2 }],
    });
  });

  it('heads a never-configured field by its spec.fields label when it has one', () => {
    const spec = stockInOrder(['ticker', 'name', 'ytdChange', 'sector', 'trend']);
    expect(withColumnShown(spec, 'price')).toEqual({
      ...spec,
      columns: [...spec.columns, { key: 'price', label: 'Price', sortable: true, priority: 2 }],
    });
  });

  it('appends kept settings under the field’s key', () => {
    const spec = stockInOrder(['ticker', 'name', 'price', 'ytdChange', 'trend']);
    expect(withColumnShown(spec, 'sector', { label: 'Sector', priority: 2 })).toEqual(
      stockInOrder(['ticker', 'name', 'price', 'ytdChange', 'trend', 'sector']),
    );
  });
});

describe('withColumnShown with a stored key', () => {
  it('keeps the field as the column key when the kept settings carry another key', () => {
    const stored = { key: 'price', label: 'Sector' } as unknown as StoredTableColumn;
    expect(withColumnShown(stock, 'sector', stored).columns.at(-1)).toEqual({
      key: 'sector',
      label: 'Sector',
    });
  });
});

describe('withColumnHidden', () => {
  it('removes exactly the column at the index and returns its settings without the key', () => {
    expect(withColumnHidden(repeatedRate, 2)).toEqual({
      spec: ratesTable,
      stored: { label: 'Change rate' },
    });
  });

  it('removes the first of two columns for a field when that index is hidden', () => {
    expect(withColumnHidden(repeatedRate, 1)).toEqual({
      spec: { ...ratesTable, columns: [{ key: 'Year' }, { key: 'Rate', label: 'Change rate' }] },
      stored: { sortable: false },
    });
  });

  it('hiding then showing Recent trend restores its heading and sparkline exactly', () => {
    const hidden = withColumnHidden(stock, 5);
    expect(hidden).toEqual({
      spec: stockInOrder(['ticker', 'name', 'price', 'ytdChange', 'sector']),
      stored: { label: 'Recent trend', sparkline: { type: 'line' }, priority: 2 },
    });
    expect(withColumnShown(hidden.spec, 'trend', hidden.stored)).toEqual(stock);
  });
});
