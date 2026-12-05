/**
 * The annotate island's state and the edits a reader (or the pointer) makes:
 * highlighting a series, adding the note, writing it, dropping it somewhere
 * new, an edit made on the chart itself, and Undo. Each runs the editor's
 * operation through the demo history, so Undo names it with the operation's
 * own label.
 */
import type { EditTransaction } from '@opendata-ai/openchart-core';
import { useRef, useState } from 'react';
import { canvasEditCall, type NoteOffset } from '../../../lib/studio-annotate';
import { highlightedSeries } from '../../../lib/studio-data';
import type { OperationCall } from '../../../lib/studio-demo';
import { record, undo } from '../../shared/demo-history';
import {
  ADD_NOTE_CALL,
  type AnnotateState,
  annotateContext,
  annotateEnd,
  annotateStart,
  highlightCall,
  noteMoveCall,
  noteOf,
  noteTextCall,
} from './annotate-states';

/** The island's state and every change to it. */
export function useAnnotateState() {
  const [state, setState] = useState<AnnotateState>(annotateEnd);
  const context = useRef(annotateContext());

  /** Records the call `make` builds from the current state (none: nothing changes), or keeps a refusal's message to show. */
  const apply = (make: (current: AnnotateState) => OperationCall | null) =>
    setState((current) => {
      const call = make(current);
      if (!call) return { ...current, draft: null };
      const result = record(current.history, call, context.current);
      return result.ok
        ? { history: result.history, draft: null, refusal: null }
        : { ...current, refusal: result.message };
    });

  return {
    state,
    /** Highlights `series` alone, or turns the highlight off when it already is. */
    toggleHighlight: (series: string) =>
      apply((current) => {
        const highlighted = highlightedSeries(current.history.project);
        const alone = highlighted.length === 1 && highlighted[0] === series;
        return highlightCall(alone ? null : series);
      }),
    /** Highlights `series` alone, unless it already is: a click on its line. */
    highlight: (series: string) =>
      apply((current) => {
        const highlighted = highlightedSeries(current.history.project);
        return highlighted.length === 1 && highlighted[0] === series ? null : highlightCall(series);
      }),
    addNote: () => apply((current) => (noteOf(current.history.project) ? null : ADD_NOTE_CALL)),
    draft: (text: string) => setState((current) => ({ ...current, draft: text })),
    commitText: (text: string) =>
      apply((current) => {
        const note = noteOf(current.history.project);
        return note && note.text !== text ? noteTextCall(note.id, text) : null;
      }),
    /** Drops the note at `offset`; a drop where it already sits records nothing. */
    dropNote: (offset: NoteOffset) =>
      apply((current) => {
        const note = noteOf(current.history.project);
        if (!note || (note.offset.dx === offset.dx && note.offset.dy === offset.dy)) return null;
        return noteMoveCall(current.history.project, note.id, offset);
      }),
    /** An edit made on the chart (a reader's drag), recorded as `canvas.edit`. */
    canvasEdit: (transaction: EditTransaction) =>
      apply((current) =>
        canvasEditCall(current.history.project, transaction, context.current.newId),
      ),
    undo: () =>
      setState((current) => ({ history: undo(current.history), draft: null, refusal: null })),
    reset: () => {
      context.current = annotateContext();
      setState(annotateStart());
    },
    showEnd: () => {
      context.current = annotateContext();
      setState(annotateEnd());
    },
  };
}
