/** Turns realistic OpenData query results into chart-import tables through the real importer. */

import { ImportRefusedError } from '@openstudio/core/errors';
import { describe, expect, it } from 'vitest';
import type { QueryResult } from './client';
import { importedFromResult } from './rows';

function result(
  columns: string[],
  types: string[],
  rows: unknown[][],
  overrides: Partial<QueryResult> = {},
): QueryResult {
  return {
    columns,
    types,
    rows,
    rowCount: rows.length,
    truncated: false,
    warnings: [],
    ...overrides,
  };
}

const ROW_ID = expect.any(String);

describe('importedFromResult', () => {
  it('keeps numbers numeric and the column order as the query returned it', () => {
    const imported = importedFromResult(
      result(
        ['rent', 'state', 'year'],
        ['DOUBLE', 'VARCHAR', 'INTEGER'],
        [
          [812.5, 'Alabama', 2024],
          [1340, 'Alaska', 2024],
        ],
      ),
    );

    expect(imported).toEqual({
      key: '_rowId',
      rows: [
        { _rowId: ROW_ID, rent: 812.5, state: 'Alabama', year: 2024 },
        { _rowId: ROW_ID, rent: 1340, state: 'Alaska', year: 2024 },
      ],
      fields: { rent: 'number', state: 'text', year: 'number' },
      columns: {
        rent: { format: { type: 'number', number: expect.anything() }, importedAs: 'rent' },
        state: { format: { type: 'text' }, importedAs: 'state' },
        year: { format: { type: 'number', number: expect.anything() }, importedAs: 'year' },
      },
    });
    expect(Object.keys(imported.fields)).toEqual(['rent', 'state', 'year']);
  });

  it('imports DATE and TIMESTAMP columns as dates, including DuckDB’s space-separated timestamps', () => {
    // Read as plain text, "2024-01-05 10:30:00" is not a date, so only the column type makes it one.
    const imported = importedFromResult(
      result(
        ['day', 'logged_at', 'rent'],
        ['DATE', 'TIMESTAMP', 'DOUBLE'],
        [
          ['2024-01-05', '2024-01-05 12:00:00', 812.5],
          ['2024-02-05', '2024-02-05 12:00:00', 820],
        ],
      ),
    );

    expect(imported.fields).toEqual({ day: 'date', logged_at: 'date', rent: 'number' });
    expect(imported.rows).toEqual([
      {
        _rowId: ROW_ID,
        day: '2024-01-05',
        logged_at: expect.stringMatching(/^2024-01-0[45]T/),
        rent: 812.5,
      },
      {
        _rowId: ROW_ID,
        day: '2024-02-05',
        logged_at: expect.stringMatching(/^2024-02-0[45]T/),
        rent: 820,
      },
    ]);
  });

  it('keeps the leading zero of FIPS codes stored as text', () => {
    const imported = importedFromResult(
      result(
        ['fips', 'rent'],
        ['VARCHAR', 'DOUBLE'],
        [
          ['01', 812.5],
          ['02', 1340],
        ],
      ),
    );

    expect(imported.fields).toEqual({ fips: 'text', rent: 'number' });
    expect(imported.rows).toEqual([
      { _rowId: ROW_ID, fips: '01', rent: 812.5 },
      { _rowId: ROW_ID, fips: '02', rent: 1340 },
    ]);
  });

  it('turns nulls into empty cells and pads a short row', () => {
    const imported = importedFromResult(
      result(
        ['state', 'rent', 'note'],
        ['VARCHAR', 'DOUBLE', 'VARCHAR'],
        [
          ['Alabama', null, 'estimate'],
          ['Alaska', 1340],
        ],
      ),
    );

    expect(imported.rows).toEqual([
      { _rowId: ROW_ID, state: 'Alabama', rent: null, note: 'estimate' },
      { _rowId: ROW_ID, state: 'Alaska', rent: 1340, note: null },
    ]);
  });

  it('refuses a result with no rows', () => {
    const empty = result(['state'], ['VARCHAR'], []);

    expect(() => importedFromResult(empty)).toThrow(ImportRefusedError);
    expect(() => importedFromResult(empty)).toThrow('OpenData returned no rows.');
  });

  it('refuses more than 20,000 rows with the importer’s own limit', () => {
    const rows = Array.from({ length: 20_001 }, (_, index) => [index]);

    expect(() => importedFromResult(result(['n'], ['INTEGER'], rows))).toThrow(
      new ImportRefusedError('Studio accepts up to 20,000 rows.'),
    );
  });
});
