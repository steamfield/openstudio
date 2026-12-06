/** Pure fixture metadata, importable by the build without its React island. */
import type { OperationCall } from '../../../lib/studio-demo';
import { chapter, click, type DemoChapter, type DemoEntry, settle, type } from '../../authoring';

export const TITLE = { role: 'textbox', name: 'Title' };
export const SUBTITLE = { role: 'textbox', name: 'Subtitle' };
export const TEXTS = ['First', 'Second', 'Third', 'Fourth', 'Finished'];
export const CALLS: readonly OperationCall[] = TEXTS.map((text, index) => ({
  name: 'text.set',
  input: { key: index % 2 ? 'subtitle' : 'title', text },
}));
export const CAPTIONS = [
  'Write the title.',
  'Add a subtitle.',
  'Revise the title.',
  'Revise the subtitle.',
  'Finish the title.',
];
export const SCRIPT: readonly DemoChapter[] = CAPTIONS.map((caption, index) =>
  chapter(
    caption,
    [
      click(index % 2 ? SUBTITLE : TITLE),
      type(index % 2 ? SUBTITLE : TITLE, TEXTS[index]),
      settle(),
    ],
    {
      calls: CALLS.slice(0, index),
      ui: { panel: index === 0 || index % 2 ? 'Title' : 'Subtitle' },
    },
  ),
);
export const ENTRY: DemoEntry = {
  id: 'test/fixture',
  kind: 'walkthrough',
  island: 'FixtureDemo',
  meta: async () => ({
    title: 'Edit chart text',
    chapters: SCRIPT.map(({ checkpoint }, i) => ({ caption: CAPTIONS[i], checkpoint })),
  }),
};
