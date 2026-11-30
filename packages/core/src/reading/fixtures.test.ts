import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { delimitedCells } from '../import/delimited';
import { tableFromCells } from '../import/table';
import { readColumn } from './detect';
import type { ColumnReading } from './types';

/**
 * The 20 synthesized newsroom spreadsheets in packages/core/test/fixtures/spreadsheets, each read
 * column by column and checked against expected.json. Every column of every file must read
 * as expected: synthesized files have no excuse for a miss.
 */

const FIXTURES = path.resolve(import.meta.dirname, '../../test/fixtures/spreadsheets');

/** What expected.json states for one column: the reading without its unread rows. */
type ExpectedReading = Omit<ColumnReading, 'unread'>;

const expected: Record<string, Record<string, ExpectedReading>> = JSON.parse(
  readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);
const files = readdirSync(FIXTURES).filter((name) => /\.(csv|tsv)$/.test(name));

/** The parts of a reading expected.json states; keys absent from the reading stay absent. */
function stated({ unread: _unread, ...reading }: ColumnReading): ExpectedReading {
  return reading;
}

describe('newsroom spreadsheets', () => {
  it('has 20 files, each with an expected reading', () => {
    expect(files).toHaveLength(20);
    expect(Object.keys(expected).sort()).toEqual([...files].sort());
  });

  it.each(files)('%s reads every column as expected', (name) => {
    const cells = delimitedCells(readFileSync(path.join(FIXTURES, name), 'utf8'));
    const [headings, ...rows] = cells;
    const data = rows.filter((row) => row.some((cell) => cell !== ''));
    const readings = Object.fromEntries(
      headings.map((heading, index) => [
        heading,
        stated(
          readColumn(
            heading,
            data.map((row) => row[index]),
          ),
        ),
      ]),
    );
    expect(readings).toEqual(expected[name]);

    const imported = tableFromCells(cells);
    expect(imported.columns).toEqual(
      Object.fromEntries(
        Object.entries(expected[name]).map(([heading, reading]) => [
          heading,
          { format: reading.format, importedAs: heading },
        ]),
      ),
    );
  });
});
