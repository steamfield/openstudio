/**
 * The annotate demo's part of the seam: turning an edit OpenChart reports on
 * the canvas into the `canvas.edit` call the editor records for it, and the
 * transaction the editor records when a text note is dropped somewhere new.
 * Both follow the editor's canvas path (`useCanvasEdit` and `Preview` in
 * apps/web/src/editor/canvas/), so Undo names a demo's move the way the
 * editor names an author's: "Move" and the note's name.
 */
import type { EditTransaction } from '@opendata-ai/openchart-core';
import { type ChartRef, formatRef, refFromElement } from '@openstudio/core/chart-ref';
import { ANNOTATION_APPEND_PATH, elementFromEdit } from '@openstudio/core/edit';
import { chartOf } from '@openstudio/core/spec-kind';
import type { OperationCall, StudioProject } from './studio-demo';

/** A text note's offset from its anchor, in pixels. */
export type NoteOffset = { dx: number; dy: number };

/** Thrown when a demo asks to move a note its project doesn't have. */
export class MissingNoteError extends Error {
  override name = 'MissingNoteError';
}

/**
 * The `canvas.edit` call for a transaction the chart reported, aimed at the
 * part its first edit names; a new note gets an id from `newId`. Null when the
 * edit names no single part, as the editor then records nothing.
 */
export function canvasEditCall(
  project: StudioProject,
  transaction: EditTransaction,
  newId: () => string,
): OperationCall | null {
  const chart = chartOf(project.spec);
  const first = transaction.ops[0];
  if (!chart || !first) return null;
  const element = elementFromEdit(chart, first);
  if (!element) return null;
  const appending = element.type === 'annotation' && element.path === ANNOTATION_APPEND_PATH;
  const target: ChartRef | null = appending
    ? { kind: 'annotation', id: newId() }
    : refFromElement(element, project.spec);
  if (!target) return null;
  return { name: 'canvas.edit', input: { target: formatRef(target), transaction } };
}

/**
 * The transaction that drops the text note `id` at `offset`: one `set` of
 * its offset, guarded by the note's id and text, as OpenChart writes a drag.
 * @throws {MissingNoteError} When the project has no text note with that id.
 */
export function noteMoveTransaction(
  project: StudioProject,
  id: string,
  offset: NoteOffset,
): EditTransaction {
  const notes = chartOf(project.spec)?.annotations ?? [];
  const index = notes.findIndex((note) => note.id === id);
  const note = notes[index];
  if (!note || note.type !== 'text') {
    throw new MissingNoteError(`The chart has no text note with the id "${id}" to move.`);
  }
  return {
    ops: [
      {
        op: 'set',
        path: `/annotations/${index}/offset`,
        value: { dx: offset.dx, dy: offset.dy },
        expect: { type: 'text', text: note.text, id },
      },
    ],
  };
}
