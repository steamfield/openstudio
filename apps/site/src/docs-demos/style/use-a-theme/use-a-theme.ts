/** W12. Labels: LayoutTab, ThemeSection and OutputSection in apps/web/src/steps/visualize/layout. */
import { chapter, click, type DemoChapter, move, settle } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';
import { builtInThemes } from '../../../lib/studio-themes';

export const THEME_ID = 'docs/style/use-a-theme';
export const THEME_TITLE = 'Use a theme';
export const TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
  { id: 'annotate', name: 'Annotate' },
  { id: 'layout', name: 'Layout' },
] as const;
const broadsheet = builtInThemes.find(({ id }) => id === 'broadsheet');
if (!broadsheet) throw new Error('W12 needs the built-in Broadsheet theme.');
export const APPLY_THEME: OperationCall = { name: 'theme.apply', input: { theme: broadsheet } };
export const DARK_MODE: OperationCall = { name: 'theme.setDarkMode', input: { mode: 'auto' } };
export const LOCALE: OperationCall = { name: 'theme.setLocale', input: { locale: 'de-DE' } };
export const END_CALLS = [APPLY_THEME, DARK_MODE, LOCALE] as const;
export const END_UI = { step: 'visualize', tab: 'layout' } as const;
export const THEME_SCRIPT: readonly DemoChapter[] = [
  chapter('Open Visualize, then Layout.', [click({ role: 'tab', name: 'Layout' })], {
    calls: [],
    ui: { step: 'visualize', tab: 'refine' },
  }),
  chapter(
    'Pick Broadsheet in Theme. The chart redraws in it.',
    [click({ role: 'row', name: 'Broadsheet' }), settle()],
    { calls: [], ui: END_UI },
  ),
  chapter(
    'Choose Reader’s device under Dark mode to follow your reader’s light or dark setting.',
    [click({ role: 'radio', name: 'Reader’s device' }), settle()],
    { calls: [APPLY_THEME], ui: END_UI },
  ),
  chapter(
    'Choose German (Germany) under Output locale to format numbers and dates for those readers.',
    [
      click({ role: 'button', name: /Output locale$/ }),
      click({ role: 'option', name: 'German (Germany)' }),
      settle(),
    ],
    { calls: [APPLY_THEME, DARK_MODE], ui: END_UI },
  ),
  chapter(
    'Find Edit themes when you need your own fonts, colors or logo.',
    [move({ role: 'link', name: 'Edit themes' })],
    { calls: END_CALLS, ui: END_UI },
  ),
];
export const meta: DemoMeta = {
  title: THEME_TITLE,
  chapters: THEME_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
