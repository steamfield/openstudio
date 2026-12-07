/**
 * Pure metadata for the walkthrough fixture: three chapters that write a line
 * chart's title and subtitle through core's real `text.set`, the start
 * project, and what the build's stills are made from.
 */

import {
  demoContext,
  type OperationCall,
  type StudioProject,
  sampleProject,
} from '../../../lib/studio-demo';
import type { WalkthroughStillsSource } from '../../../lib/walkthrough-stills';
import { chapter, click, type DemoChapter, type DemoEntry, settle, type } from '../../authoring';
import { type DemoHistory, playCalls } from '../../state/demo-history';

export const WALKTHROUGH_ID = 'test/walkthrough';
export const WALKTHROUGH_TITLE = 'Title a chart';

const TITLE = { role: 'textbox', name: 'Title' };
const SUBTITLE = { role: 'textbox', name: 'Subtitle' };

/** Each chapter's field, text and caption, in order. Each chapter makes one call. */
const EDITS = [
  { key: 'title', target: TITLE, text: 'Park visits peak in July', caption: 'Write the title.' },
  {
    key: 'subtitle',
    target: SUBTITLE,
    text: 'Monthly visitors, 2025',
    caption: 'Add a subtitle under it.',
  },
  { key: 'title', target: TITLE, text: 'Visits peak in July', caption: 'Shorten the title.' },
] as const;

export const WALKTHROUGH_CAPTIONS = EDITS.map(({ caption }) => caption);

/** Every call the script makes, in order. */
export const WALKTHROUGH_CALLS: readonly OperationCall[] = EDITS.map(({ key, text }) => ({
  name: 'text.set',
  input: { key, text },
}));

export const WALKTHROUGH_SCRIPT: readonly DemoChapter[] = EDITS.map(
  ({ target, text, caption }, index) =>
    chapter(caption, [click(target), type(target, text), settle()], {
      calls: WALKTHROUGH_CALLS.slice(0, index),
    }),
);

export const WALKTHROUGH_ENTRY: DemoEntry = {
  id: WALKTHROUGH_ID,
  kind: 'walkthrough',
  island: 'WalkthroughFixture',
  meta: async () => ({
    title: WALKTHROUGH_TITLE,
    chapters: WALKTHROUGH_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
  }),
};

const SAMPLE = sampleProject('line');
export const walkthroughStart = (): StudioProject => structuredClone(SAMPLE);
export const walkthroughContext = () => demoContext(WALKTHROUGH_ID, () => 0);

/** The history once chapter `index` is done. */
export function chapterHistory(index: number): DemoHistory {
  return playCalls(walkthroughStart(), WALKTHROUGH_CALLS.slice(0, index + 1), walkthroughContext());
}

/** The project once chapter `index` is done. */
export function chapterEnd(index: number): StudioProject {
  return chapterHistory(index).project;
}

export const WALKTHROUGH_STILLS_SOURCE: WalkthroughStillsSource = {
  id: WALKTHROUGH_ID,
  start: SAMPLE,
  chapters: WALKTHROUGH_SCRIPT,
  endCalls: WALKTHROUGH_CALLS,
};
