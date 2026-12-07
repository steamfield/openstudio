/** W8's mount-free script. Labels: HighlightRows.tsx, ColorsSection.tsx and PalettePicker.tsx in the editor. */
import { chapter, click, type DemoChapter, move, settle } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';

export const HIGHLIGHT_ID = 'docs/make-the-chart/highlight-and-color';
export const HIGHLIGHT_TITLE = 'Highlight and color';
export const STORY_SERIES = 'Renewables';
export const VISUALIZE_TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
  { id: 'annotate', name: 'Annotate' },
  { id: 'layout', name: 'Layout' },
] as const;

const FIRST: OperationCall = { name: 'colors.setHighlight', input: { values: ['Oil'] } };
const BOTH: OperationCall = {
  name: 'colors.setHighlight',
  input: { values: ['Oil', STORY_SERIES] },
};
const NORMAL: OperationCall = { name: 'colors.setHighlight', input: { values: [] } };
const TEALS: OperationCall = { name: 'colors.setPalette', input: { scheme: 'teal' } };
const REFINE = { step: 'visualize', tab: 'refine' } as const;
export const HIGHLIGHT_END_CALLS: readonly OperationCall[] = [FIRST, BOTH, NORMAL, TEALS];
export const HIGHLIGHT_END_UI = { ...REFINE, selected: STORY_SERIES };

export const HIGHLIGHT_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'Open Refine and find Colors.',
    [
      click({ role: 'tab', name: 'Refine' }),
      // Section.tsx opens Colors expanded, so clicking its heading would close it.
      move({ role: 'button', name: /^Colors/ }),
    ],
    { calls: [], ui: { ...REFINE, tab: 'chart-type' } },
  ),
  chapter(
    'Choose Highlight in Color mode.',
    [click({ role: 'radio', name: 'Highlight' }), settle()],
    { calls: [], ui: REFINE },
  ),
  chapter(
    'Tick Renewables too. Ticked series keep their color and the rest turn gray.',
    [click({ role: 'checkbox', name: 'Highlight Renewables' }), settle()],
    { calls: [FIRST], ui: REFINE },
  ),
  chapter(
    'Click the Renewables line to select its row in Colors.',
    [click({ role: 'button', name: 'Select the Renewables line', proxy: 'chart part' }), settle()],
    { calls: [FIRST, BOTH], ui: REFINE },
  ),
  chapter(
    'Choose Series, then pick Teals in Palette to color every series.',
    [
      click({ role: 'radio', name: 'Series' }),
      settle(),
      click({ role: 'button', name: /(^|\s)Palette$/ }),
      click({ role: 'option', name: 'Teals' }),
      settle(),
    ],
    { calls: [FIRST, BOTH], ui: HIGHLIGHT_END_UI },
  ),
];

export const meta: DemoMeta = {
  title: HIGHLIGHT_TITLE,
  chapters: HIGHLIGHT_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
