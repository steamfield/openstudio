/** W7 metadata. Labels traced to steps/visualize/chart-type and core operations. */
import { chapter, click, type DemoChapter, scrollWithin, settle } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';
export const CHOOSE_TYPE_ID = 'docs/make-the-chart/choose-a-chart-type';
export const CHOOSE_TYPE_TITLE = 'Choose a chart type';
export const TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
  { id: 'annotate', name: 'Annotate' },
  { id: 'layout', name: 'Layout' },
] as const;
export const AREA: OperationCall = { name: 'chartType.choose', input: { type: 'area' } };
export const GROUPED: OperationCall = {
  name: 'chartType.choose',
  input: { type: 'grouped-column' },
};
export const VALUES: OperationCall = {
  name: 'columns.set',
  input: { role: 'values', columns: ['Members'] },
};
export const END_CALLS = [AREA, GROUPED, VALUES];
export const END_UI = { step: 'visualize', tab: 'chart-type', question: 'change' };
const ON_TYPE = { step: 'visualize', tab: 'chart-type' };
const PANEL = { role: 'tabpanel', name: 'Chart type' };
const grouped = { role: 'row', name: 'Grouped column' };
export const CHOOSE_TYPE_SCRIPT: readonly DemoChapter[] = [
  chapter('Open Chart type in Visualize.', [click({ role: 'tab', name: 'Chart type' })], {
    calls: [],
    ui: { step: 'visualize', tab: 'refine' },
  }),
  chapter(
    'Choose Change over time under What do you want to show? to narrow your suggestions.',
    [
      click({ role: 'button', name: /What do you want to show\?$/ }),
      click({ role: 'option', name: 'Change over time' }),
    ],
    { calls: [], ui: ON_TYPE },
  ),
  chapter(
    'Pick Area from Suggested for your data.',
    [
      click({
        role: 'row',
        name: 'Area',
        within: { role: 'grid', name: 'Suggested for your data' },
      }),
      settle(),
    ],
    { calls: [], ui: END_UI },
  ),
  chapter(
    'Scroll the gallery and choose Grouped column. Read the reasons on grayed-out types.',
    [scrollWithin(PANEL, grouped), click(grouped), settle()],
    { calls: [AREA], ui: END_UI },
  ),
  chapter(
    'Choose Members under Values to change which numbers your chart uses.',
    [
      scrollWithin(PANEL, { role: 'button', name: /Values$/ }),
      click({ role: 'button', name: /Values$/ }),
      click({ role: 'option', name: /^Members/ }),
      settle(),
    ],
    { calls: [AREA, GROUPED], ui: END_UI },
  ),
  chapter(
    'Switch to Grouped bar to remove a note that no longer fits, then press Undo to bring it back.',
    [
      scrollWithin(PANEL, { role: 'row', name: 'Grouped bar' }),
      click({ role: 'row', name: 'Grouped bar' }),
      settle(),
      click({ role: 'button', name: 'Undo' }),
      settle(),
    ],
    { calls: END_CALLS, ui: END_UI },
  ),
];
export const meta: DemoMeta = {
  title: CHOOSE_TYPE_TITLE,
  chapters: CHOOSE_TYPE_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
