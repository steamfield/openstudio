/** W3 metadata. Labels: library/ImportBox, shared/SheetPicker and app/routes in apps/web/src. */
import {
  chapter,
  click,
  type DemoChapter,
  dropFile,
  move,
  settle,
  wait,
} from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';
import workbook from './workbook.json' with { type: 'json' };

export const UPLOAD_FILE_ID = 'docs/add-data/upload-a-file';
export const UPLOAD_FILE_TITLE = 'Upload a file';
export const SHEETS = workbook;
export const SAMPLE_SHEET = '2024';
export const WORKBOOK = {
  name: 'trips.xlsx',
  type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  // Parsed ahead of time from trips.xlsx, so the island never loads the editor's Excel reader.
  rows: workbook[1].rows,
};
export const CREATE: OperationCall = { name: 'chartType.applyFirstSuggestion', input: {} };
export const UPLOAD_FILE_END_CALLS = [CREATE];
export const UPLOAD_FILE_END_UI = { step: 'visualize', sheet: SAMPLE_SHEET };
export const UPLOAD_FILE_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'Drag a CSV, TSV, XLSX or JSON file onto the box, or press Choose a file.',
    [
      move({ role: 'button', name: 'Choose a file' }),
      dropFile({ role: 'group', name: 'Paste a table or drop a file' }, WORKBOOK),
    ],
    { calls: [], ui: { step: 'new' } },
  ),
  chapter(
    'Choose the 2024 sheet from the workbook, then press Import sheet.',
    [
      click({ role: 'radio', name: SAMPLE_SHEET }),
      click({ role: 'button', name: 'Import sheet' }),
      settle(),
    ],
    { calls: [], ui: { step: 'new', picker: 'open' } },
  ),
  chapter(
    'Check your imported rows on Data. The editor has picked a chart from your columns.',
    [wait(600)],
    { calls: [CREATE], ui: { step: 'data', sheet: SAMPLE_SHEET } },
  ),
  chapter(
    'Check the row and column count above the grid. Keep data files within 5 MB and 20,000 rows.',
    [wait(600)],
    { calls: [CREATE], ui: { step: 'data', sheet: SAMPLE_SHEET } },
  ),
  chapter(
    'Go to Visualize to see your chart.',
    [click({ role: 'link', name: 'Visualize' }), settle()],
    { calls: [CREATE], ui: { step: 'data', sheet: SAMPLE_SHEET } },
  ),
];
export const meta: DemoMeta = {
  title: UPLOAD_FILE_TITLE,
  chapters: UPLOAD_FILE_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
