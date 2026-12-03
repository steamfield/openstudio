/**
 * How the annotate demo turns edits on its chart into the editor's own
 * operations (studio-annotate.ts): a dropped note becomes one `canvas.edit`
 * that Undo names "Move …", run through core's real operations.
 */
import { describe, expect, it } from 'vitest';
import { NOTE_ANCHOR } from '../../../landing/annotate';
import {
  canvasEditCall,
  MissingNoteError,
  noteMoveTransaction,
} from '../../../lib/studio-annotate';
import { demoContext, runOperation, type StudioProject } from '../../../lib/studio-demo';
import { ADD_NOTE_CALL, annotateStart } from './annotate-states';

/** The sample with one note added at Amazon's 2024 point, and that note's id. */
function withNote(): { project: StudioProject; id: string } {
  const added = runOperation(annotateStart().history.project, ADD_NOTE_CALL, demoContext('test'));
  if (!added.ok) throw new Error(added.message);
  const spec = added.project.spec as { annotations?: { id?: string }[] };
  const id = spec.annotations?.at(-1)?.id;
  if (!id) throw new Error('The added note has no id.');
  return { project: added.project, id };
}

describe('dropping a note', () => {
  it('records one canvas.edit that sets the offset, named Move and the note', () => {
    const { project, id } = withNote();
    const call = canvasEditCall(
      project,
      noteMoveTransaction(project, id, { dx: -120, dy: -40 }),
      () => 'unused',
    );
    expect(call).toEqual({
      name: 'canvas.edit',
      input: {
        target: `annotation:${id}`,
        transaction: {
          ops: [
            {
              op: 'set',
              path: '/annotations/0/offset',
              value: { dx: -120, dy: -40 },
              expect: { type: 'text', text: '$638 billion', id },
            },
          ],
        },
      },
    });
    if (!call) return;
    const moved = runOperation(project, call, demoContext('test'));
    expect(moved.ok && moved.label).toBe('Move the note “$638 billion”');
    const notes = moved.ok ? (moved.project.spec as { annotations: unknown[] }).annotations : [];
    expect(notes).toEqual([
      expect.objectContaining({
        id,
        text: '$638 billion',
        x: NOTE_ANCHOR.x,
        offset: { dx: -120, dy: -40 },
      }),
    ]);
  });

  it('refuses to move a note the chart does not have, naming the id', () => {
    const { project } = withNote();
    expect(() => noteMoveTransaction(project, 'gone', { dx: 0, dy: 0 })).toThrow(
      new MissingNoteError('The chart has no text note with the id "gone" to move.'),
    );
  });

  it('records nothing for an edit that names no part', () => {
    const { project } = withNote();
    expect(canvasEditCall(project, { ops: [] }, () => 'unused')).toBeNull();
  });
});
