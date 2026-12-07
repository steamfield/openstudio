import { chapter, click, type DemoChapter, settle } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';
export const ID = 'docs/share/export-an-image';
export const TITLE = 'Export an image';
export const SITE_ADDRESS = 'https://example.com/charts';
export const START_UI = {
  step: 'visualize',
  format: 'png',
  size: 'chart',
  chartOnly: 'false',
} as const;
export const END_UI = {
  ...START_UI,
  step: 'publish',
  format: 'svg',
  size: 'social',
  chartOnly: 'true',
} as const;
export const END_CALLS: readonly OperationCall[] = [];
export const SCRIPT: readonly DemoChapter[] = [
  chapter('Go to Publish.', [click({ role: 'link', name: 'Publish' }), settle()], {
    calls: [],
    ui: { step: 'visualize', format: 'png', size: 'chart', chartOnly: 'false' },
  }),
  chapter(
    'Choose SVG in Format for an image that stays sharp at any size.',
    [click({ role: 'radio', name: 'SVG' })],
    { calls: [], ui: { ...START_UI, step: 'publish' } },
  ),
  chapter(
    'Choose Social card in Size for a 1200 by 630 pixel image.',
    [click({ role: 'button', name: /Size$/ }), click({ role: 'option', name: /^Social card/ })],
    { calls: [], ui: { ...START_UI, step: 'publish', format: 'svg' } },
  ),
  chapter(
    'Turn on Chart only, without title and footer if your page has its own headline.',
    [click({ role: 'checkbox', name: 'Chart only, without title and footer' })],
    { calls: [], ui: { ...START_UI, step: 'publish', format: 'svg', size: 'social' } },
  ),
  chapter(
    'Press Export image to save the file.',
    [click({ role: 'button', name: 'Export image' })],
    { calls: [], ui: END_UI },
  ),
];
export const meta: DemoMeta = {
  title: TITLE,
  chapters: SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
