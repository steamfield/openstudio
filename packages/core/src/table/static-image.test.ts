/** The static proof is checked against OpenChart's own SVG at the requested width. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { expect, test } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { ProjectFormatError } from '../errors';
import { tableOf } from '../spec-kind';
import {
  staticImage,
  TableImageSizeError,
  tableImageScope,
  verifyTableImage,
} from './static-image';

const table = tableSpec(
  [
    { Stop: 'Central', Trips: 500 },
    { Stop: 'West', Trips: 800 },
  ],
  {
    columns: [{ key: 'Stop' }, { key: 'Trips', total: true }],
    sort: { column: 'Trips', direction: 'desc' },
    totalRow: true,
    pagination: { pageSize: 1 },
    search: true,
  },
);
function picture(spec: TableSpec, width: number) {
  const output = tableOf(staticImage(spec, width));
  if (!output) throw new Error('Expected a table image');
  const svg = renderStaticSVG(structuredClone(output), { width, watermark: false });
  verifyTableImage(output, width, svg);
  return [...svg.matchAll(/<text\b[^>]*>([^<]+)<\/text>/g)].map((match) => match[1]);
}

test('draws every sorted row and a labelled total without altering interactive controls', () => {
  expect(picture(table, 800)).toEqual([
    'STOP',
    'TRIPS',
    'West',
    '800',
    'Central',
    '500',
    'Total · 2 rows',
    '1,300',
  ]);
  expect([table.search, table.pagination, table.totalRow]).toEqual([true, { pageSize: 1 }, true]);
});
test.each(['cards', 'priority'] as const)(
  'names omitted totals in the Phone proof for %s',
  (mobileLayout) => {
    const spec = { ...table, mobileLayout };
    expect(tableImageScope(spec, 320)).toBe(
      '2 rows in saved order, across all pages. Search is ignored. Omitted at 320 px: Trips (including total).',
    );
    expect(picture(spec, 320)).toEqual(['STOP', 'West', 'Central']);
  },
);
test('scroll keeps all columns in the Phone file', () => {
  const spec = { ...table, mobileLayout: 'scroll' as const };
  expect(tableImageScope(spec, 320)).toBe(
    '2 rows in saved order, across all pages. Search is ignored.',
  );
  expect(picture(spec, 320)).toEqual([
    'STOP',
    'TRIPS',
    'West',
    '800',
    'Central',
    '500',
    'Total · 2 rows',
    '1,300',
  ]);
});
test('refuses the old one-page drawing instead of shipping a partial image', () => {
  const svg = renderStaticSVG(structuredClone(table), { width: 800 });
  expect(() => verifyTableImage(table, 800, svg)).toThrow(ProjectFormatError);
});
test('refuses a drawing with more rows than the fallback promised', () => {
  const svg = renderStaticSVG({ ...structuredClone(table), pagination: false }, { width: 800 });
  expect(() => verifyTableImage(table, 800, svg, 1)).toThrow(
    'The image does not show the expected rows and columns. Choose a wider size or download the reader CSV.',
  );
});
test('refuses a full-height drawing missing a promised column', () => {
  const svg = renderStaticSVG({ ...structuredClone(table), pagination: false }, { width: 320 });
  expect(() => verifyTableImage(table, 800, svg)).toThrow(ProjectFormatError);
});
test('refuses an oversized image before drawing rows', () => {
  const oversized = {
    ...table,
    data: Array.from({ length: 500 }, (_, i) => ({ Stop: String(i), Trips: i })),
  };
  expect(() => staticImage(oversized, 800)).toThrow(TableImageSizeError);
  expect(() => staticImage(oversized, 800)).toThrow(
    'Too many rows for a table image. Filter the table or download the reader CSV.',
  );
});

test('falls back to the first field if no Phone column is priority 1', () => {
  const spec = {
    ...table,
    columns: [
      { key: 'Stop', priority: 3 as const },
      { key: 'Trips', priority: 2 as const },
    ],
  };
  expect(picture(spec, 320)).toEqual(['STOP', 'West', 'Central']);
});
test('keeps both the total label and the first column sum when Phone shows only Trips', () => {
  const spec = {
    ...table,
    columns: [
      { key: 'Trips', priority: 1 as const },
      { key: 'Stop', priority: 3 as const },
    ],
  };
  expect(picture(spec, 320)).toEqual(['TRIPS', '800', '500', 'Total · 2 rows', '1,300']);
});

test('refuses a measured image that outgrows the minimum row estimate', () => {
  const spec = {
    ...table,
    pagination: false as const,
    density: 'relaxed' as const,
    data: Array.from({ length: 330 }, (_, i) => ({ Stop: String(i), Trips: i })),
  };
  expect(() => picture(spec, 800)).toThrow(TableImageSizeError);
  expect(() => picture(spec, 800)).toThrow(
    'The table image is too large. Filter the table or download the reader CSV.',
  );
});

test('a missing viewBox is a malformed image and cannot trigger an excerpt', () => {
  const svg = renderStaticSVG({ ...structuredClone(table), pagination: false }, { width: 800 });
  expect(() => verifyTableImage(table, 800, svg.replace('viewBox=', 'missing='))).toThrow(
    'The image has no valid width.',
  );
});
