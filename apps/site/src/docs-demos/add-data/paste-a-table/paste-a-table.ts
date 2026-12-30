/** W2 metadata. Labels: steps/data/{ImportDialog,ReplacementColumns,DataToolbar}.tsx. */
import { chapter, click, type DemoChapter, paste, settle } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';

export const PASTE_TABLE_ID = 'docs/add-data/paste-a-table';
export const PASTE_TABLE_TITLE = 'Paste a table';
export const CHART_TITLE = 'Student rides rise in spring';
/** Illustrative monthly counts, with a renamed value column to teach matching. */
export const PASTE_TABLE_TSV =
  'Month\tPass\tRides\n2024-01\tMonthly pass\t30\n2024-01\tStudent pass\t50\n2024-02\tMonthly pass\t35\n2024-02\tStudent pass\t90\n2024-03\tMonthly pass\t40\n2024-03\tStudent pass\t140';
/** Recorded from core’s reader; the browser contract compares this checkpoint with the live paste. */
export const REPLACE_CALL: OperationCall = {
  name: 'data.replaceData',
  input: {
    imported: {
      rows: [
        {
          _rowId: 'row-1',
          Month: '2024-01',
          Pass: 'Monthly pass',
          Rides: 30,
        },
        {
          _rowId: 'row-2',
          Month: '2024-01',
          Pass: 'Student pass',
          Rides: 50,
        },
        {
          _rowId: 'row-3',
          Month: '2024-02',
          Pass: 'Monthly pass',
          Rides: 35,
        },
        {
          _rowId: 'row-4',
          Month: '2024-02',
          Pass: 'Student pass',
          Rides: 90,
        },
        {
          _rowId: 'row-5',
          Month: '2024-03',
          Pass: 'Monthly pass',
          Rides: 40,
        },
        {
          _rowId: 'row-6',
          Month: '2024-03',
          Pass: 'Student pass',
          Rides: 140,
        },
      ],
      key: '_rowId',
      columns: {
        Month: {
          format: {
            type: 'date',
            date: 'YYYY-MM',
          },
          importedAs: 'Month',
        },
        Pass: {
          format: {
            type: 'text',
          },
          importedAs: 'Pass',
        },
        Rides: {
          format: {
            type: 'number',
            number: {
              decimal: '.',
              group: '',
              prefix: '',
              suffix: '',
              parensNegative: false,
            },
          },
          importedAs: 'Rides',
        },
      },
      fields: {
        Month: 'date',
        Pass: 'text',
        Rides: 'number',
      },
    },
    mapping: {
      Trips: 'Rides',
    },
  },
};
export const PASTE_TABLE_END_CALLS = [REPLACE_CALL] as const;
export const PASTE_TABLE_END_UI = { step: 'visualize' } as const;
const OPEN = { step: 'data', dialog: 'import' } as const;
const PASTED = { ...OPEN, paste: 'sample' } as const;
const REPLACING = { ...PASTED, mode: 'replace' } as const;
const MATCHED = { ...REPLACING, Trips: 'Rides' } as const;

// React Aria Select's trigger is a button named "<selected value> <field label>".
export const PASTE_TABLE_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'In the Data step, press Import data.',
    [click({ role: 'button', name: 'Import data' })],
    { calls: [], ui: { step: 'data' } },
  ),
  chapter(
    'Paste your table into Or paste data.',
    [paste({ role: 'textbox', name: 'Or paste data' }, PASTE_TABLE_TSV)],
    { calls: [], ui: OPEN },
  ),
  chapter(
    'Choose Replace data · keep this design to keep your colors, notes and title.',
    [
      click({ role: 'button', name: 'Replace data · keep this design Import action' }),
      click({ role: 'option', name: 'Replace data · keep this design' }),
    ],
    { calls: [], ui: PASTED },
  ),
  chapter(
    'Match each column the chart uses to a column in the new table.',
    [
      click({ role: 'button', name: 'Month Month' }),
      click({ role: 'option', name: 'Month' }),
      click({ role: 'button', name: 'Pass Pass' }),
      click({ role: 'option', name: 'Pass' }),
      click({ role: 'button', name: 'Choose replacement column Trips' }),
      click({ role: 'option', name: 'Rides' }),
    ],
    { calls: [], ui: REPLACING },
  ),
  chapter(
    'Press Replace data. The grid shows the new rows.',
    [click({ role: 'button', name: 'Replace data' }), settle()],
    { calls: [], ui: MATCHED },
  ),
  chapter(
    'Check the chart in Visualize. Undo brings back the old data in one step.',
    [click({ role: 'link', name: 'Visualize' }), settle()],
    { calls: PASTE_TABLE_END_CALLS, ui: { step: 'data' } },
  ),
];
export const meta: DemoMeta = {
  title: PASTE_TABLE_TITLE,
  chapters: PASTE_TABLE_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
