import { chapter, click, type DemoChapter, settle, type } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';
export const ID = 'docs/share/embed-on-your-site';
export const TITLE = 'Embed it on your site';
export const SITE_ADDRESS = 'https://example.com/charts';
export const START_UI = { step: 'publish', address: '', code: 'responsive' } as const;
export const END_UI = { ...START_UI, address: SITE_ADDRESS } as const;
export const END_CALLS: readonly OperationCall[] = [
  { name: 'published.setGetTheData', input: { columns: ['Year', 'Trips'] } },
];
export const SCRIPT: readonly DemoChapter[] = [
  chapter(
    "In Publish, type your site's address in Site address.",
    [
      click({ role: 'textbox', name: 'Site address' }),
      type({ role: 'textbox', name: 'Site address' }, SITE_ADDRESS),
    ],
    { calls: [], ui: START_UI },
  ),
  chapter(
    'Press Download embed for a folder to upload to your site.',
    [click({ role: 'button', name: 'Download embed' })],
    { calls: [], ui: { ...START_UI, address: SITE_ADDRESS } },
  ),
  chapter(
    "Choose Responsive in Code to fit the chart to your article's column.",
    [click({ role: 'radio', name: 'Responsive' })],
    { calls: [], ui: { ...START_UI, address: SITE_ADDRESS } },
  ),
  chapter('Copy the embed code into your page.', [click({ role: 'button', name: 'Copy' })], {
    calls: [],
    ui: { ...START_UI, address: SITE_ADDRESS },
  }),
  chapter(
    'Turn on Get the data to let readers download the columns you choose.',
    [click({ role: 'switch', name: 'Get the data' }), settle()],
    { calls: [], ui: { ...START_UI, address: SITE_ADDRESS } },
  ),
];
export const meta: DemoMeta = {
  title: TITLE,
  chapters: SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
