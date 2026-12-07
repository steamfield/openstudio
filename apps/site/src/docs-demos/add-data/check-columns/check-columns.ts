/** W5 metadata. Labels: steps/data/ColumnHeader.tsx, ColumnMenu.tsx and ColumnNotices.tsx in apps/web. */
import { chapter, click, type DemoChapter, wait } from '../../../demo/authoring';
import { hover } from '../../../demo/player/script';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';

export const CHECK_COLUMNS_ID = 'docs/add-data/check-columns';
export const CHECK_COLUMNS_TITLE = 'Check how columns were read';
export const CHECK_COLUMNS_TSV = 'Year\tVisitors\n2023\t120\n2024\t150\n2025\tunknown';
export const MIXED_LABEL = 'Text, 2 of 3 look like numbers';
export const READ_NUMBER: OperationCall = {
  name: 'data.setColumnType',
  input: {
    column: 'Visitors',
    type: 'number',
    format: {
      type: 'number',
      number: { decimal: '.', group: '', prefix: '', suffix: '', parensNegative: false },
    },
    unreadable: 'empty',
  },
};
export const READ_YEAR_NUMBER: OperationCall = {
  name: 'data.setColumnType',
  input: { column: 'Year', type: 'number' },
};
const header = (column: string, label: string) => ({
  role: 'button',
  name: `${column} column, ${label}. Open column menu`,
});
const start = { calls: [], ui: { step: 'data' } };
const numbers = { calls: [READ_NUMBER], ui: { step: 'data' } };
const dates = { calls: [READ_NUMBER, READ_YEAR_NUMBER], ui: { step: 'data' } };

/** Undo in the last chapter leaves Visitors numeric and Year as dates. */
export const CHECK_COLUMNS_END_CALLS = [READ_NUMBER];
export const CHECK_COLUMNS_END_UI = { step: 'data' };
export const CHECK_COLUMNS_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'Point at Year to check how your column was read: text, number or date.',
    [hover(header('Year', 'Date, as YYYY'))],
    start,
  ),
  chapter(
    'Rest your pointer on Visitors to see its values, missing count and first values.',
    [hover(header('Visitors', MIXED_LABEL), 2000)],
    start,
  ),
  chapter(
    'Read the mixed-values notice to find the row holding the odd value.',
    [wait(1800)],
    start,
  ),
  chapter(
    'Press Read as number, leave row 3 empty to use the visitor counts as numbers.',
    [click({ role: 'button', name: 'Read as number, leave row 3 empty' })],
    start,
  ),
  chapter(
    'Open the Year column menu and choose Number under Read as to use the years as numbers.',
    [click(header('Year', 'Date, as YYYY')), click({ role: 'menuitem', name: 'Number' })],
    numbers,
  ),
  chapter(
    'Press Undo to take back the number reading and return Year to dates.',
    [click({ role: 'button', name: 'Undo' })],
    dates,
  ),
];
export const meta: DemoMeta = {
  title: CHECK_COLUMNS_TITLE,
  chapters: CHECK_COLUMNS_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
