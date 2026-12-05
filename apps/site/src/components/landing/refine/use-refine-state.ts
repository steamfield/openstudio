/**
 * The refine island's state and the edits a reader (or the pointer) makes:
 * selecting a part, typing in a field, committing it, highlighting a series
 * and undoing. Each commit runs the editor's operation through the demo
 * history, so the Undo button names it with the operation's own label.
 */
import { useMemo, useRef, useState } from 'react';
import { highlightedSeries, titleOf } from '../../../lib/studio-data';
import { type OperationCall, runOperation } from '../../../lib/studio-demo';
import { record, undo } from '../../shared/demo-history';
import {
  axisTitleOf,
  type Part,
  type RefineState,
  refineContext,
  refineEnd,
  refineStart,
} from './refine-states';

/** The operation a text field commits with, and the value it holds now. */
function fieldEdit(field: string, text: string): OperationCall {
  if (field === 'title') return { name: 'text.set', input: { key: 'title', text } };
  const axis = field === 'axis:x' ? 'x' : 'y';
  return { name: 'axis.setTitle', input: { axis, title: text } };
}

/** The committed value of a text field. */
function fieldValue(state: RefineState, field: string): string {
  const { project } = state.history;
  if (field === 'title') return titleOf(project);
  return axisTitleOf(project, field === 'axis:x' ? 'x' : 'y');
}

/** The island's state and every change to it. */
export function useRefineState() {
  const [state, setState] = useState<RefineState>(refineEnd);
  const context = useRef(refineContext());
  // Preview the same operation commit uses, without adding a step to history.
  const project = useMemo(() => {
    const committed = state.history.project;
    if (!state.draft) return committed;
    const result = runOperation(
      committed,
      fieldEdit(state.draft.field, state.draft.text),
      refineContext(),
    );
    return result.ok ? result.project : committed;
  }, [state.history.project, state.draft]);

  /** Records `call` as one Undo step, or keeps the refusal's message to show. */
  const apply = (current: RefineState, call: OperationCall): RefineState => {
    const result = record(current.history, call, context.current);
    return result.ok
      ? { ...current, history: result.history, draft: null, refusal: null }
      : { ...current, refusal: result.message };
  };

  return {
    state,
    project,
    select: (part: Part | null) =>
      setState((current) => ({ ...current, selected: part, draft: null, refusal: null })),
    draft: (field: string, text: string) =>
      setState((current) => ({ ...current, draft: { field, text } })),
    commit: (field: string, text: string) =>
      setState((current) =>
        text === fieldValue(current, field)
          ? { ...current, draft: null, refusal: null }
          : apply(current, fieldEdit(field, text)),
      ),
    toggleHighlight: (series: string) =>
      setState((current) => {
        const on = highlightedSeries(current.history.project).includes(series);
        return apply(current, {
          name: 'colors.setHighlight',
          input: { values: on ? [] : [series] },
        });
      }),
    undo: () =>
      setState((current) => ({
        ...current,
        history: undo(current.history),
        draft: null,
        refusal: null,
      })),
    reset: () => {
      context.current = refineContext();
      setState(refineStart());
    },
    showEnd: () => {
      context.current = refineContext();
      setState(refineEnd());
    },
  };
}
