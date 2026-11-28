/** Refusals for ambiguous column targets and inputs the renderer cannot use. */

import { expect, it } from 'vitest';
import { newProject } from '../core/project';
import { referencePatterns } from '../patterns';
import { expectBadInput, run } from './fixtures/operation-assertions';
import { ratesTable } from './fixtures/phase-3-projects';

const table = newProject(ratesTable);
const repeatedRate = newProject({
  ...ratesTable,
  columns: [...ratesTable.columns, { key: 'Rate', label: 'Change rate' }],
});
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

it('refuses an inherited property as a map palette', () => {
  expectBadInput(map, 'map.setPalette', { scheme: 'constructor' }, 'scheme');
});

it('refuses a table format the number renderer cannot use', () => {
  expectBadInput(table, 'tableColumn.setFormat', { ref: rate, format: '!!!' }, 'format');
});

it('refuses a map format the number renderer cannot use', () => {
  expectBadInput(map, 'map.setFormat', { format: '!!!' }, 'format');
});
