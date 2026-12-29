import { expect, test } from 'vitest';
import { type CellDraft, type DraftSource, draftContinues } from './cell-draft';
import type { GridColumn } from './types';

const BUS: GridColumn = { key: 'Bus', label: 'Bus', type: 'number', hidden: false };
const GERMAN: GridColumn['format'] = {
  type: 'number',
  number: { decimal: ',', group: '.', prefix: '', suffix: '', parensNegative: false },
};
const ROW = { id: 'a', Month: 'Jan', Bus: 1200 };
const DRAFT: CellDraft = { row: 0, column: BUS, rowKey: 'id', original: ROW, text: '1799' };
const SOURCE: DraftSource = { rows: [ROW], rowKey: 'id', columns: [BUS] };

test.each<[string, boolean, Partial<DraftSource>]>([
  [
    'an equal row read again with its keys in another order',
    true,
    { rows: [{ Bus: 1200, Month: 'Jan', id: 'a' }] },
  ],
  ['the column hidden', true, { columns: [{ ...BUS, hidden: true }] }],
  ['another row changed', true, { rows: [ROW, { id: 'b', Month: 'May', Bus: 9 }] }],
  ['another row at the index', false, { rows: [{ id: 'b', Month: 'May', Bus: 1590 }, ROW] }],
  ['the same values under a new row id', false, { rows: [{ ...ROW, id: 'b' }] }],
  [
    'the same id with another value elsewhere in the row',
    false,
    { rows: [{ ...ROW, Month: 'May' }] },
  ],
  ['another identity field', false, { rowKey: 'Month' }],
  ['no rows', false, { rows: [] }],
  ['the column gone', false, { columns: [] }],
  ['the column read as another type', false, { columns: [{ ...BUS, type: 'text' }] }],
  ['the column read in another number format', false, { columns: [{ ...BUS, format: GERMAN }] }],
])('with %s, whether the draft continues is %s', (_name, continues, change) => {
  expect(draftContinues(DRAFT, { ...SOURCE, ...change })).toBe(continues);
});
