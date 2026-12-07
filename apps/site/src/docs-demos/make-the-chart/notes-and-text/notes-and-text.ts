/** W10 metadata: editor labels checked against Annotate's TextSection and AnnotationSettings. */
import { chapter, click, type DemoChapter, settle, type } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import { NOTE_FIRST_TEXT, NOTE_MOVE_STEP, NOTE_TEXT } from '../../../landing/annotate';
import type { OperationCall } from '../../../lib/studio-demo';
export const NOTES_ID = 'docs/make-the-chart/notes-and-text';
export const NOTES_TITLE = 'Add notes and text';
export const CHART_TITLE = 'Amazon revenue rose 11% in 2024';
export const DESCRIPTION = 'Annual revenue, in billions of US dollars';
export const SOURCE = 'Company annual reports (SEC 10-K filings)';
export const NOTE_ID = 'revenue-note';
export const TEXT_CALLS: readonly OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: CHART_TITLE } },
  { name: 'text.set', input: { key: 'subtitle', text: DESCRIPTION } },
  { name: 'text.set', input: { key: 'source', text: SOURCE } },
];
export const ADD_NOTE: OperationCall = {
  name: 'canvas.edit',
  input: {
    target: `annotation:${NOTE_ID}`,
    transaction: {
      ops: [
        {
          op: 'add',
          path: '/annotations/-',
          value: { type: 'text', x: '2024-01-01', y: 638, text: NOTE_FIRST_TEXT },
        },
      ],
    },
  },
};
export const WRITE_NOTE: OperationCall = {
  name: 'annotation.update',
  input: { ref: `annotation:${NOTE_ID}`, changes: { text: NOTE_TEXT } },
};
export const MOVE_NOTE: OperationCall = {
  name: 'canvas.edit',
  input: {
    target: `annotation:${NOTE_ID}`,
    transaction: {
      ops: [
        {
          op: 'set',
          path: '/annotations/0/offset',
          value: { dx: -180, dy: -30 },
          expect: { type: 'text', id: NOTE_ID, text: NOTE_TEXT },
        },
      ],
    },
  },
};
export const PHONE_NOTE: OperationCall = {
  name: 'annotation.update',
  input: { ref: `annotation:${NOTE_ID}`, changes: { phone: 'show' } },
};
export const END_CALLS = [...TEXT_CALLS, ADD_NOTE, WRITE_NOTE, MOVE_NOTE, PHONE_NOTE];
const UI = { step: 'visualize', tab: 'annotate' };
export const END_UI = { ...UI, tool: 'refline' };
const target = (role: string, name: string | RegExp) => ({ role, name });
export const NOTES_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'Open Annotate and write your Title, Description and Source name.',
    [
      click(target('tab', 'Annotate')),
      type(target('textbox', 'Title'), CHART_TITLE),
      type(target('textbox', 'Description'), DESCRIPTION),
      type(target('textbox', 'Source name'), SOURCE),
      settle(),
    ],
    { calls: [], ui: UI },
  ),
  chapter('Under Add, press Text to place a note.', [click(target('button', 'Text'))], {
    calls: TEXT_CALLS,
    ui: UI,
  }),
  chapter(
    'Click Amazon’s 2024 value to anchor your note there.',
    [
      click({ role: 'button', name: 'Add a note at Amazon’s 2024 value', proxy: 'chart part' }),
      settle(),
    ],
    { calls: TEXT_CALLS, ui: { ...UI, tool: 'text' } },
  ),
  chapter('Type your note in Text.', [type(target('textbox', 'Text'), NOTE_TEXT), settle()], {
    calls: [...TEXT_CALLS, ADD_NOTE],
    ui: UI,
  }),
  chapter('Drag your note into open space. Its connector follows.', [NOTE_MOVE_STEP, settle()], {
    calls: [...TEXT_CALLS, ADD_NOTE, WRITE_NOTE],
    ui: UI,
  }),
  chapter(
    'Choose Keep on the chart in On phones to keep your note beside its point at narrow widths.',
    [click(target('button', /On phones$/)), click(target('option', 'Keep on the chart')), settle()],
    { calls: [...TEXT_CALLS, ADD_NOTE, WRITE_NOTE, MOVE_NOTE], ui: UI },
  ),
  chapter(
    'Press Range to mark a period, or Line to mark one value.',
    [click(target('button', 'Range')), click(target('button', 'Line'))],
    { calls: END_CALLS, ui: UI },
  ),
];
export const meta: DemoMeta = {
  title: NOTES_TITLE,
  chapters: NOTES_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
