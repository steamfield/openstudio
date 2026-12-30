import { describe, expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { thrownBy } from '../../test/fixtures/thrown-and-frozen';
import { type Cell, importDelimited } from '../document';
import { CellReadError, ImportRefusedError, ProjectFormatError } from '../errors';
import { readCell } from '../reading/cells';
import type { ColumnFormat } from '../reading/types';
import { delimitedCells } from './delimited';
import { tableFromCells } from './table';

const TEXT: ColumnFormat = { type: 'text' };
const PLAIN_NUMBER: ColumnFormat = {
  type: 'number',
  number: { decimal: '.', group: '', prefix: '', suffix: '', parensNegative: false },
};
const ISO_DATE: ColumnFormat = { type: 'date', date: 'ISO' };

/** Checks that `run` refuses with exactly the class `kind` and the sentence `message`. */
function expectRefusal(
  run: () => unknown,
  kind: typeof ImportRefusedError | typeof ProjectFormatError | typeof CellReadError,
  message: string,
): void {
  const error = thrownBy(run);
  expect(error).toBeInstanceOf(kind);
  expect((error as Error).constructor).toBe(kind);
  expect((error as Error).message).toBe(message);
}

/** A header and `count` data rows of one numeric column. */
function numberRows(count: number): string[][] {
  return [['n'], ...Array.from({ length: count }, (_, index) => [String(index)])];
}

describe('delimited text to cells', () => {
  it.each([
    [
      'a tab',
      'a\tb,c\n1\t2,3',
      [
        ['a', 'b,c'],
        ['1', '2,3'],
      ],
    ],
    [
      'more semicolons than commas',
      'a;b;c,d\n1;2;3,4',
      [
        ['a', 'b', 'c,d'],
        ['1', '2', '3,4'],
      ],
    ],
    [
      'commas',
      'a,b\n1,2',
      [
        ['a', 'b'],
        ['1', '2'],
      ],
    ],
    [
      'a quoted comma in a semicolon file',
      '"Amount, EUR";Year\n"1,5";2024',
      [
        ['Amount, EUR', 'Year'],
        ['1,5', '2024'],
      ],
    ],
    [
      'as many semicolons as commas',
      'a;b,c\n1;2,3',
      [
        ['a;b', 'c'],
        ['1;2', '3'],
      ],
    ],
  ])('sniffs the delimiter from %s on the first line', (_name, text, cells) => {
    expect(delimitedCells(text)).toEqual(cells);
  });

  it('ends a row at every line ending and drops a leading byte order mark', () => {
    expect(delimitedCells('﻿a,b\r\n1,2\n3,4\r5,6')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
      ['5', '6'],
    ]);
  });
});

describe('cells to imported data', () => {
  it('reads every column and records its format and imported heading, and nothing else', () => {
    expect(
      importDelimited('Region,Rate,Day\nNorth,3.5,2020-03-04\nSouth,4.1,2020-03-05', counter()),
    ).toEqual({
      key: '_rowId',
      fields: { Region: 'text', Rate: 'number', Day: 'date' },
      rows: [
        { _rowId: '1', Region: 'North', Rate: 3.5, Day: '2020-03-04' },
        { _rowId: '2', Region: 'South', Rate: 4.1, Day: '2020-03-05' },
      ],
      columns: {
        Region: { format: TEXT, importedAs: 'Region' },
        Rate: { format: PLAIN_NUMBER, importedAs: 'Rate' },
        Day: { format: ISO_DATE, importedAs: 'Day' },
      },
    });
  });

  it('stores placeholders as empty in a number column and as written in a text column', () => {
    expect(importDelimited('Region,Rate\nNorth,n/a\n-,4.5', counter()).rows).toEqual([
      { _rowId: '1', Region: 'North', Rate: null },
      { _rowId: '2', Region: '-', Rate: 4.5 },
    ]);
  });

  it('trims headings', () => {
    const imported = tableFromCells(
      [
        [' Region ', 'Rate '],
        ['North', '3.5'],
      ],
      counter(),
    );
    expect(imported.rows).toEqual([{ _rowId: '1', Region: 'North', Rate: 3.5 }]);
    expect(Object.keys(imported.columns ?? {})).toEqual(['Region', 'Rate']);
  });

  it('skips blank lines and rows of empty cells', () => {
    const imported = importDelimited('a,b\n1,2\n\n3,4\n,', counter());
    expect(imported.rows).toEqual([
      { _rowId: '1', a: 1, b: 2 },
      { _rowId: '2', a: 3, b: 4 },
    ]);
  });

  it('names the identity field _rowId, or __rowId when a column takes that name', () => {
    expect(tableFromCells([['a'], ['x']], counter()).key).toBe('_rowId');
    const imported = tableFromCells(
      [
        ['_rowId', 'a'],
        ['r1', 'x'],
      ],
      counter(),
    );
    expect(imported.key).toBe('__rowId');
    expect(imported.rows).toEqual([{ __rowId: '1', _rowId: 'r1', a: 'x' }]);
  });

  it('keeps typed Excel cells as they are and reads booleans as TRUE or FALSE', () => {
    const cells: Cell[][] = [
      ['Name', 'Amount', 'Day', 'Logged', 'Active', 'Note'],
      [
        'A',
        12.5,
        new Date(Date.UTC(2020, 2, 4)),
        new Date(Date.UTC(2020, 2, 4, 9, 30)),
        true,
        null,
      ],
      ['B', 3, new Date(Date.UTC(2021, 0, 31)), new Date(Date.UTC(2021, 0, 31, 18)), false, 'x'],
    ];
    expect(tableFromCells(cells, counter())).toEqual({
      key: '_rowId',
      fields: {
        Name: 'text',
        Amount: 'number',
        Day: 'date',
        Logged: 'date',
        Active: 'text',
        Note: 'text',
      },
      rows: [
        {
          _rowId: '1',
          Name: 'A',
          Amount: 12.5,
          Day: '2020-03-04',
          Logged: '2020-03-04T09:30:00.000Z',
          Active: 'TRUE',
          Note: null,
        },
        {
          _rowId: '2',
          Name: 'B',
          Amount: 3,
          Day: '2021-01-31',
          Logged: '2021-01-31T18:00:00.000Z',
          Active: 'FALSE',
          Note: 'x',
        },
      ],
      columns: {
        Name: { format: TEXT, importedAs: 'Name' },
        Amount: { format: PLAIN_NUMBER, importedAs: 'Amount' },
        Day: { format: ISO_DATE, importedAs: 'Day' },
        Logged: { format: ISO_DATE, importedAs: 'Logged' },
        Active: { format: TEXT, importedAs: 'Active' },
        Note: { format: TEXT, importedAs: 'Note' },
      },
    });
  });

  it('reads a column of number and text cells from their text', () => {
    const numbers = tableFromCells([['Rate'], [3.5], ['4.1']], counter());
    expect(numbers.rows.map((row) => row.Rate)).toEqual([3.5, 4.1]);
    expect(numbers.columns?.Rate).toEqual({ format: PLAIN_NUMBER, importedAs: 'Rate' });
    const mixed = tableFromCells([['Rate'], [3.5], ['8.1*']], counter());
    expect(mixed.rows.map((row) => row.Rate)).toEqual(['3.5', '8.1*']);
    expect(mixed.fields).toEqual({ Rate: 'text' });
    expect(mixed.columns?.Rate).toEqual({ format: TEXT, importedAs: 'Rate' });
  });
});

describe('table refusals are typed and say what to do', () => {
  it.each([
    [
      'a duplicate heading',
      [
        ['a', 'a'],
        ['1', '2'],
      ],
    ],
    [
      'an empty heading',
      [
        ['a', ''],
        ['1', '2'],
      ],
    ],
  ])('refuses %s', (_name, cells) => {
    const error = thrownBy(() => tableFromCells(cells));
    expect(error).toBeInstanceOf(ImportRefusedError);
    const duplicate = _name === 'a duplicate heading';
    expect(error).toMatchObject({
      message: duplicate
        ? 'Row 1 is the header. Columns 1 and 2 are both called a.'
        : 'Row 1 is the header. Column 2 has no heading.',
      numbered: [
        ['a', duplicate ? 'a 2' : 'Column 2'],
        ['1', '2'],
      ],
    });
  });

  it('offers a header repair only for a complete row of names above matching data', () => {
    const title = ['Report'];
    const columnNames = ['Region', 'Sales'];
    const east = ['East', '4'];
    const west = ['West', '5'];
    const issue = thrownBy(() => tableFromCells([title, columnNames, east, west]));
    expect(issue).toBeInstanceOf(ImportRefusedError);
    expect(issue).toMatchObject({
      message: 'Row 1 is the header and has 1 column. Row 2 has 2 values.',
      repairs: [
        { label: 'Use row 2 as headings and skip 1 row', cells: [columnNames, east, west] },
      ],
    });
    for (const rows of [
      [east, west],
      [['Region', 'Region'], east],
      [['Region', ''], east],
      [['Region', '__proto__'], east],
      [columnNames, ['East', '4', '5']],
      [columnNames],
    ]) {
      expectRefusal(
        () => tableFromCells([title, ...rows]),
        ProjectFormatError,
        'Row 1 is the header and has 1 column. Row 2 has 2 values. Remove any title rows above the headings.',
      );
    }
  });

  it('refuses a reserved heading', () => {
    expectRefusal(
      () => tableFromCells([['__proto__'], ['1']]),
      ImportRefusedError,
      'Rename the reserved column heading before importing.',
    );
  });

  it('refuses a table with no data rows', () => {
    expectRefusal(
      () =>
        tableFromCells([
          ['a', 'b'],
          ['', ''],
        ]),
      ProjectFormatError,
      'Add at least one data row below the headings.',
    );
  });

  it('names a ragged row, counting the header as row 1', () => {
    const text = 'a,b,c\n1,2,3\n1,2,3\n1,2,3\n1,2,3\n1,2,3\n1,2,3,4';
    const message = 'Row 7 has 4 values and the header has 3 columns.';
    expectRefusal(() => tableFromCells(delimitedCells(text)), ProjectFormatError, message);
    expectRefusal(() => importDelimited(text), ProjectFormatError, message);
  });

  it('numbers a ragged row as it sits in the table, counting skipped blank lines', () => {
    expectRefusal(
      () => importDelimited('a,b\n1,2\n\n1,2,3'),
      ProjectFormatError,
      'Row 4 has 3 values and the header has 2 columns.',
    );
  });

  it('refuses unclosed quotes', () => {
    const message =
      'Check quoted values: close every quote, escape quotes as "", and separate columns with delimiters.';
    expectRefusal(() => delimitedCells('name,value\nA,"12'), ProjectFormatError, message);
    expectRefusal(() => importDelimited('name,value\nA,"12'), ProjectFormatError, message);
  });

  it('refuses binary input', () => {
    const message = 'This is not text. Choose a CSV, TSV or XLSX file.';
    expectRefusal(() => delimitedCells('a,b\n1,\u00002'), ImportRefusedError, message);
    expectRefusal(() => importDelimited('a,b\n1,\u00002'), ImportRefusedError, message);
  });

  it('refuses 20,001 rows', () => {
    const message = 'Studio accepts up to 20,000 rows.';
    const cells = numberRows(20_001);
    expectRefusal(() => tableFromCells(cells), ImportRefusedError, message);
    expectRefusal(() => importDelimited(cells.join('\n')), ImportRefusedError, message);
  });

  it('refuses data over 5 MB', () => {
    const message = 'Choose a document smaller than 5 MB.';
    const long = 'x'.repeat(600);
    const cells = [['note'], ...Array.from({ length: 10_000 }, () => [long])];
    expectRefusal(() => tableFromCells(cells), ImportRefusedError, message);
    expectRefusal(
      () => importDelimited(`note\n${'x'.repeat(5_000_001)}`),
      ImportRefusedError,
      message,
    );
  });

  it('refuses a cell that does not read in its number column, as a ProjectFormatError', () => {
    const error = thrownBy(() => readCell('8.1*', PLAIN_NUMBER, 'Rate'));
    expect(error).toBeInstanceOf(CellReadError);
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect((error as Error).message).toBe("“8.1*” isn't a number. Rate reads numbers like 1234.5.");
  });
});
