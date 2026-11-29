/** Whether a table overflows the phone preview in its phone layout. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { countriesTable } from '../../test/table-fixtures';
import { overflowsPhone, PHONE_PREVIEW_WIDTH } from './phone-fit';

/** The stock sample: six columns, among them a sparkline. */
function stockTable(): TableSpec {
  const spec = referencePatterns.find(({ id }) => id === 'table')?.spec;
  if (!spec || !('type' in spec) || spec.type !== 'table')
    throw new Error('The stock table sample is missing from the reference patterns.');
  return spec;
}

const stock = stockTable();
const byKey = Object.fromEntries(countriesTable.columns.map((column) => [column.key, column]));

/** A 60-character link with no break opportunity a browser would take. */
const REPORT_LINK = 'https://www.example.org/reports/annual-review-2024-final.pdf';

/** The countries table in Horizontal scroll showing only `keys`, with `rows` in place of its data. */
function countriesIn(keys: string[], rows: TableSpec['data'] = countriesTable.data): TableSpec {
  return {
    ...countriesTable,
    mobileLayout: 'scroll',
    data: rows,
    columns: keys.map((key) => byKey[key]),
  };
}

describe('overflowsPhone', () => {
  it('is true for the six-column stock table in Horizontal scroll', () => {
    expect(overflowsPhone({ ...stock, mobileLayout: 'scroll' })).toBe(true);
  });

  it.each(['priority', 'cards'] as const)('is false for the stock table in %s', (mobileLayout) => {
    expect(overflowsPhone({ ...stock, mobileLayout })).toBe(false);
  });

  it('is false for two columns of short words in Horizontal scroll', () => {
    expect(overflowsPhone(countriesIn(['country', 'region']))).toBe(false);
  });

  it('is true for two columns when one Notes cell holds a long link, though compiled widths fit', () => {
    const rows = countriesTable.data.map((row, index) =>
      index === 0 ? { ...row, notes: REPORT_LINK } : row,
    );
    expect(overflowsPhone(countriesIn(['country', 'notes'], rows))).toBe(true);
  });

  it('is true when explicit widths push two columns past the phone width', () => {
    const spec = countriesIn(['country', 'region']);
    expect(
      overflowsPhone({
        ...spec,
        columns: spec.columns.map((column) => ({ ...column, width: '200px' })),
      }),
    ).toBe(true);
  });

  it.each([
    ['percent', '60%', true],
    ['bare-number', '200', true],
    ['percent', '40%', false],
  ])('sizes %s widths the way the engine does (%s each)', (_form, width, overflows) => {
    const spec = countriesIn(['country', 'region']);
    expect(
      overflowsPhone({ ...spec, columns: spec.columns.map((column) => ({ ...column, width })) }),
    ).toBe(overflows);
  });

  it('measures at the width it is given rather than the Phone preset', () => {
    const scroll: TableSpec = { ...stock, mobileLayout: 'scroll' };
    expect([overflowsPhone(scroll, PHONE_PREVIEW_WIDTH), overflowsPhone(scroll, 1280)]).toEqual([
      true,
      false,
    ]);
  });
});
