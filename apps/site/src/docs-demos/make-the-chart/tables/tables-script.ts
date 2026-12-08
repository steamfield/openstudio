/** W11 metadata. Labels: ChartTypeTab, TableSettings and ShowAsField in apps/web. */
import { chapter, click, type DemoChapter, settle } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';

export const TABLES_ID = 'docs/make-the-chart/tables';
export const TABLES_TITLE = 'Make a table';
export const COLUMN = '2024 share';
export const CHOOSE_TABLE: OperationCall = { name: 'chartType.choose', input: { type: 'table' } };
export const SHOW_BAR: OperationCall = {
  name: 'tableColumn.setCellVisualization',
  input: { ref: `column:${COLUMN}`, columnIndex: 3, visualization: 'bar' },
};
export const SEARCH_OFF: OperationCall = { name: 'table.setSearch', input: { search: false } };
export const PAGE_FIVE: OperationCall = { name: 'table.setRowsPerPage', input: { rowsPerPage: 5 } };
export const SEARCH: OperationCall = { name: 'table.setSearch', input: { search: true } };
export const PAGE: OperationCall = { name: 'table.setRowsPerPage', input: { rowsPerPage: 10 } };
export const TABLES_END_CALLS = [
  CHOOSE_TABLE,
  SHOW_BAR,
  SEARCH_OFF,
  PAGE_FIVE,
  SEARCH,
  PAGE,
] as const;
export const TABLES_END_UI = { step: 'visualize', tab: 'refine', column: COLUMN } as const;
export const SHOW_AS_OPTIONS = [
  { value: 'plain', label: 'Text' },
  { value: 'bar', label: 'Bar' },
  { value: 'heatmap', label: 'Heatmap' },
  { value: 'delta', label: 'Change' },
  { value: 'sparkline', label: 'Sparkline' },
  { value: 'image', label: 'Image' },
  { value: 'flag', label: 'Flag' },
  { value: 'category', label: 'Colored category' },
] as const;
export type ShowAs = (typeof SHOW_AS_OPTIONS)[number]['value'];
export const TABLES_SCRIPT: readonly DemoChapter[] = [
  chapter('Pick Table in Chart type.', [click({ role: 'row', name: 'Table' }), settle()], {
    calls: [],
    ui: { step: 'visualize', tab: 'chart-type' },
  }),
  chapter(
    'Open Refine, select the 2024 share column, then close Table columns & reading to leave room for its settings.',
    [
      click({ role: 'tab', name: 'Refine' }),
      settle(),
      click({
        role: 'button',
        name: `Select column ${COLUMN}`,
        proxy: 'The table header is drawn by OpenChart.',
      }),
      click({ role: 'button', name: /^Table columns & reading/ }),
      settle(),
    ],
    { calls: [CHOOSE_TABLE], ui: { step: 'visualize', tab: 'chart-type' } },
  ),
  chapter(
    'Choose Bar in Show as to compare the shares inside the cells.',
    [
      click({ role: 'button', name: /(^|\s)Show as$/ }),
      click({ role: 'option', name: 'Bar' }),
      settle(),
    ],
    { calls: [CHOOSE_TABLE], ui: { ...TABLES_END_UI, reading: 'closed' } },
  ),
  chapter(
    'Open Table columns & reading, then turn off Let readers search to remove the search box.',
    [
      click({ role: 'button', name: /^Table columns & reading/ }),
      click({ role: 'checkbox', name: 'Let readers search' }),
      settle(),
    ],
    { calls: [CHOOSE_TABLE, SHOW_BAR], ui: { ...TABLES_END_UI, reading: 'closed' } },
  ),
  chapter(
    'Choose 5 in Rows per page to show five rows at a time.',
    [
      click({ role: 'button', name: /(^|\s)Rows per page$/ }),
      click({ role: 'option', name: '5' }),
      settle(),
    ],
    { calls: [CHOOSE_TABLE, SHOW_BAR, SEARCH_OFF], ui: TABLES_END_UI },
  ),
  chapter(
    'Turn on Let readers search and choose 10 in Rows per page to finish with search and ten rows per page.',
    [
      click({ role: 'checkbox', name: 'Let readers search' }),
      settle(),
      click({ role: 'button', name: /(^|\s)Rows per page$/ }),
      click({ role: 'option', name: '10' }),
      settle(),
    ],
    { calls: [CHOOSE_TABLE, SHOW_BAR, SEARCH_OFF, PAGE_FIVE], ui: TABLES_END_UI },
  ),
];
export const meta: DemoMeta = {
  title: TABLES_TITLE,
  chapters: TABLES_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
