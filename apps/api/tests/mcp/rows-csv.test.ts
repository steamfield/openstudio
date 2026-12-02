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
    new ImportRefusedError('Row values must be text, numbers, booleans or null.'),
  );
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
