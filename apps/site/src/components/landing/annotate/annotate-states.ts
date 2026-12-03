/**
 * The annotate demo's state, apart from React: the undo history, the note
 * text being typed, and a refused edit's message. It starts from the revenue
 * sample; its end, which the server renders, is the sample after the
 * script's four edits, each the operation the editor records for it.
 */
import {
  ANNOTATE_SAMPLE,
  ANNOTATE_SERIES,
  NOTE_ANCHOR,
  NOTE_DROP,
  NOTE_FIRST_TEXT,
  NOTE_TEXT,
} from '../../../landing/annotate';
import { canvasEditCall, type NoteOffset, noteMoveTransaction } from '../../../lib/studio-annotate';
import {
  demoContext,
  type OperationCall,
  type StudioProject,
  sampleProject,
} from '../../../lib/studio-demo';
import {
  type DemoHistory,
  DemoScriptError,
  type OperationContext,
  playCalls,
  recordStep,
  startHistory,
} from '../refine/demo-history';

/** Everything the island shows. */
export type AnnotateState = { history: DemoHistory; draft: string | null; refusal: string | null };

/** A text note on the chart: its id and its text. */
export type Note = { id: string; text: string };

/** A fresh operation context for one play, so the script's note gets the same id each time. */
export function annotateContext(): OperationContext {
  return demoContext('annotate');
}

/** Highlights `series` alone, or turns the highlight off when it is the one highlighted. */
export function highlightCall(series: string | null): OperationCall {
  return { name: 'colors.setHighlight', input: { values: series === null ? [] : [series] } };
}

/** Adds a text note at Amazon's 2024 value, starting with that value. */
export const ADD_NOTE_CALL: OperationCall = {
  name: 'annotation.add',
  input: { draft: { kind: 'text', axis: 'x', ...NOTE_ANCHOR, text: NOTE_FIRST_TEXT } },
};

/** Changes the text of note `id`. */
export function noteTextCall(id: string, text: string): OperationCall {
  return { name: 'annotation.update', input: { ref: `annotation:${id}`, changes: { text } } };
}

/** The `canvas.edit` that drops note `id` at `offset`, as the editor records a drag. */
export function noteMoveCall(
  project: StudioProject,
  id: string,
  offset: NoteOffset,
): OperationCall {
  const call = canvasEditCall(project, noteMoveTransaction(project, id, offset), () => id);
  if (!call) throw new DemoScriptError(`The note "${id}" can't be moved: it has no unique id.`);
  return call;
}

/** The first text note on the chart, or null when there is none. */
export function noteOf(project: StudioProject): Note | null {
  const spec = project.spec;
  const notes = 'annotations' in spec ? (spec.annotations ?? []) : [];
  const note = notes.find((annotation) => annotation.type === 'text');
  return note?.type === 'text' && note.id ? { id: note.id, text: note.text } : null;
}

/** The series the chart highlights now. */
export function highlightOf(project: StudioProject): string[] {
  const spec = project.spec;
  if (!('encoding' in spec)) return [];
  const color = spec.encoding.color;
  const highlight = color && 'highlight' in color ? color.highlight : undefined;
  return typeof highlight === 'string' ? [highlight] : (highlight ?? []);
}

/** Before the script: the sample as core ships it. */
export function annotateStart(): AnnotateState {
  return { history: startHistory(sampleProject(ANNOTATE_SAMPLE)), draft: null, refusal: null };
}

/**
 * After the script, and what the server renders: Amazon highlighted, the
 * note added, rewritten and dropped at NOTE_DROP.
 * @throws {DemoScriptError} When an operation refuses a step.
 */
export function annotateEnd(): AnnotateState {
  const context = annotateContext();
  const added = playCalls(
    sampleProject(ANNOTATE_SAMPLE),
    [highlightCall(ANNOTATE_SERIES), ADD_NOTE_CALL],
    context,
  );
  const note = noteOf(added.project);
  if (!note) throw new DemoScriptError('The annotate demo added no note.');
  const written = recordStep(added, noteTextCall(note.id, NOTE_TEXT), context);
  const moved = recordStep(written, noteMoveCall(written.project, note.id, NOTE_DROP), context);
  return { history: moved, draft: null, refusal: null };
}
