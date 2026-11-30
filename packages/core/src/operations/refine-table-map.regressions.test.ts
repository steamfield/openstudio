/** Column targeting and labels, plus refusals for inputs the renderer cannot use. */

import { expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { ratesTable } from '../../test/fixtures/phase-3-projects';
import { newProject, updateSpec } from '../project';

const table = newProject(ratesTable);
const changeRate = { key: 'Rate', label: 'Change rate', sortable: false };
const repeatedRateTable = {
  ...ratesTable,
  columns: [...ratesTable.columns, changeRate],
};
const repeatedRate = newProject(repeatedRateTable);
const mapSample = referencePatterns.find(({ id }) => id === 'map')?.spec;
if (!mapSample || !('type' in mapSample) || mapSample.type !== 'map')
  throw new Error('Expected a map sample.');
const map = newProject(mapSample);
const rate = 'column:Rate';

it('refuses a field reference that could change either of two columns', () => {
  expect(run(repeatedRate, 'tableColumn.setHeading', { ref: rate, heading: 'Change' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'The Rate field is shown in 2 columns. Choose which one.',
  });
});

it('refuses to move a column when the supplied index points to a different field', () => {
  expect(run(table, 'tableColumn.moveEarlier', { ref: rate, columnIndex: 0 })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Column 1 does not show Rate. Choose a column for Rate.',
  });
});

it('names the displayed column in the sorting undo label', () => {
  expectEdit(
    repeatedRate,
    { name: 'tableColumn.setSortable', input: { ref: rate, columnIndex: 2, sortable: true } },
    updateSpec(repeatedRate, {
      ...repeatedRateTable,
      columns: [...ratesTable.columns, { ...changeRate, sortable: true }],
    }),
    'Allow sorting by Change rate',
  );
});

it('uses the previous heading in the heading undo label', () => {
  expectEdit(
    repeatedRate,
    {
      name: 'tableColumn.setHeading',
      input: { ref: rate, columnIndex: 2, heading: 'Rate change' },
    },
    updateSpec(repeatedRate, {
      ...repeatedRateTable,
      columns: [...ratesTable.columns, { ...changeRate, label: 'Rate change' }],
    }),
    'Set the Change rate column heading to “Rate change”',
  );
});

it('uses the moved column heading in the move undo label', () => {
  expectEdit(
    repeatedRate,
    { name: 'tableColumn.moveEarlier', input: { ref: rate, columnIndex: 2 } },
    updateSpec(repeatedRate, {
      ...repeatedRateTable,
      columns: [ratesTable.columns[0], changeRate, ratesTable.columns[1]],
    }),
    'Move the Change rate column earlier',
  );
});

it('refuses an inherited property as a map palette', () => {
  expectBadInput(map, 'map.setPalette', { scheme: 'constructor' }, 'scheme');
});

it('refuses a table format the number renderer cannot use', () => {
  expectBadInput(table, 'tableColumn.setFormat', { ref: rate, format: '!!!' }, 'format');
});

it('refuses a map format the number renderer cannot use', () => {
  expectBadInput(map, 'map.setFormat', { format: '!!!' }, 'format');
});
