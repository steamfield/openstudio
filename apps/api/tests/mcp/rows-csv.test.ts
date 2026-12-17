import { expect, test } from 'bun:test';
import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_IMPORT_BYTES } from '@openstudio/core/import/limits';
import { rowsText } from '../../src/mcp/rows-csv';

test('rows CSV quotes every heading, escapes delimiters and preserves sparse scalar cells', () => {
  expect(
    rowsText([
      { ' {heading}': '"quoted",;\t\r\n', value: 42, flag: true, empty: null },
      { later: 'é', value: false, empty: undefined },
      { ' {heading}': 'plain', value: 0, flag: '', empty: null },
    ]),
  ).toBe(
    '" {heading}","value","flag","empty","later"\n' +
      '"""quoted"",;\t\r\n",42,true,,\n' +
      ',false,,,é\n' +
      'plain,0,,,',
  );
});

test.each([
  [{}],
  [[]],
  [new Date(0)],
])('rows CSV refuses a non-scalar cell %j with one typed message', (cell) => {
  expect(() => rowsText([{ value: cell }])).toThrow(ImportRefusedError);
  expect(() => rowsText([{ value: cell }])).toThrow(
    new ImportRefusedError('Row values must be text, finite numbers, booleans or null.'),
  );
});

test.each([
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
])('rows CSV refuses the non-finite number %p with one typed message', (value) => {
  expect(() => rowsText([{ value }])).toThrow(
    new ImportRefusedError('Row values must be text, finite numbers, booleans or null.'),
  );
});

test.each([
  [[], 'array rows'],
  [[1, 2], 'scalar rows'],
])('rows CSV refuses %s with the keyed-row conversion example', (row) => {
  expect(() => rowsText([row])).toThrow(
    new ImportRefusedError(
      'Supply rows keyed by column name. For OpenData, check that column names are unique and each row has one value per column. Then use rows.map(row => Object.fromEntries(columns.map((name, i) => [name, row[i]]))).',
    ),
  );
});

test('rows CSV refuses an empty row list with a nonempty-row message', () => {
  expect(() => rowsText([])).toThrow(new ImportRefusedError('Supply at least one row.'));
});

test('rows CSV accepts exactly the import byte limit and refuses the next byte', () => {
  const value = 'x'.repeat(MAX_IMPORT_BYTES - '"value"\n'.length);
  expect(rowsText([{ value }])).toBe(`"value"\n${value}`);
  expect(() => rowsText([{ value: `${value}x` }])).toThrow(
    new ImportRefusedError('These rows come to more than 5 MB as CSV. Send fewer rows or columns.'),
  );
});

test.each(['é', '"'])('rows CSV counts UTF-8 and escaped quote bytes for %j', (cell) => {
  const value = cell.repeat(MAX_IMPORT_BYTES / 2);
  expect(() => rowsText([{ value }])).toThrow(
    new ImportRefusedError('These rows come to more than 5 MB as CSV. Send fewer rows or columns.'),
  );
});
