import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareProject } from '../project';

/** Row identities 1, 2 and on, so whole projects can be compared. */
function counter(): () => string {
  let id = 0;
  return () => String(++id);
}

const original = tableProject(importDelimited('country,value\nJapan,84.7\nBrazil,75.8', counter()));

describe('data.setCells for one cell', () => {
  it('writes the value read in the column’s format and names the cell', () => {
    const source = [original.source[0], { ...original.source[1], value: 90.5 }];
    expectEdit(
      original,
      { name: 'data.setCells', input: { start: { row: 1, column: 'value' }, cells: [['90.5']] } },
      prepareProject({ ...original, source }, original.recipe),
      'Edit value, row 2',
    );
  });

  it('refuses text that does not read in the column, with the cell sentence', () => {
    expect(
      run(original, 'data.setCells', {
        start: { row: 0, column: 'value' },
        cells: [['not a number']],
      }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: '“not a number” is not a number in value. Correct the value or read value as text.',
    });
  });

  it('refuses an edit to the row identity column', () => {
    expect(
      run(original, 'data.setCells', { start: { row: 0, column: '_rowId' }, cells: [['9']] }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'The row identity cannot be edited.',
    });
  });

  it.each([
    ['cells that are not text', { start: { row: 0, column: 'value' }, cells: [[1]] }, 'cells'],
    ['a negative row', { start: { row: -1, column: 'value' }, cells: [['1']] }, 'start.row'],
  ])('refuses %s as input naming the field', (_, input, field) => {
    expectBadInput(original, 'data.setCells', input, field);
  });
});
