/** Project edits shared by demo islands; UI selection stays with the island. */
import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type OperationCall, runOperation, type StudioProject } from '../../lib/studio-demo';
import type { DemoCheckpoint } from '../player/script';
import {
  type DemoHistory,
  type OperationContext,
  type RecordResult,
  record,
  recordStep,
  redo,
  redoLabel,
  startHistory,
  undo,
  undoLabel,
} from './demo-history';

export type DemoProjectOptions = {
  start: () => StudioProject;
  /** A history preserves the server-rendered Undo label as well as the end project. */
  end: () => StudioProject | DemoHistory;
  context: () => OperationContext;
  /** Unknown keys return null/undefined, so an unrelated field is harmless. */
  fieldCall: (project: StudioProject, key: string, text: string) => OperationCall | null;
  /** Hero desk behavior: Undo names and drops an open successful draft first. */
  draftUndo?: boolean;
  fieldValue: (project: StudioProject, key: string) => string | undefined;
};

type ProjectState = {
  history: DemoHistory;
  draft: { key: string; text: string } | null;
  refusal: string | null;
  checkpointUi: DemoCheckpoint['ui'];
};

function historyOf(value: StudioProject | DemoHistory): DemoHistory {
  return 'past' in value ? value : startHistory(value);
}

/** Starts at the SSR end state. Every committed change uses the real operation history. */
export function useDemoProject(options: DemoProjectOptions) {
  const [state, setState] = useState<ProjectState>(() => ({
    history: historyOf(options.end()),
    draft: null,
    refusal: null,
    checkpointUi: undefined,
  }));
  const [context] = useState(() => ({ current: options.context() }));
  // A typing completion may draft and commit in the same React batch.
  const current = useRef(state);
  const update = (next: ProjectState) => {
    current.current = next;
    setState(next);
  };
  const replace = (value: StudioProject | DemoHistory, ui?: DemoCheckpoint['ui']) => {
    context.current = options.context();
    update({ history: historyOf(value), draft: null, refusal: null, checkpointUi: ui });
  };
  const apply = (
    input: OperationCall | ((project: StudioProject) => OperationCall | null),
  ): RecordResult => {
    const before = current.current;
    const call = typeof input === 'function' ? input(before.history.project) : input;
    if (!call) return { ok: true, history: before.history };
    let result = record(before.history, call, context.current);
    if (result.ok && result.history.project === before.history.project)
      result = { ok: true, history: before.history };
    update(
      result.ok
        ? { ...before, history: result.history, draft: null, refusal: null }
        : { ...before, refusal: result.message },
    );
    return result;
  };
  /** The editor records a title as you type, so an open successful draft leaves nothing to redo. */
  const draftOpen = (from: ProjectState): boolean => {
    const draft = from.draft;
    if (!draft) return false;
    const call = options.fieldCall(from.history.project, draft.key, draft.text);
    return (
      !!call &&
      options.fieldValue(from.history.project, draft.key) !== draft.text &&
      runOperation(from.history.project, call, options.context()).ok
    );
  };
  const preview = useMemo(() => {
    if (!state.draft) return null;
    const call = options.fieldCall(state.history.project, state.draft.key, state.draft.text);
    if (!call) return null;
    const result = runOperation(state.history.project, call, options.context());
    return result.ok ? result : null;
  }, [state.history.project, state.draft, options.fieldCall, options.context]);

  return {
    project: preview?.project ?? state.history.project,
    history: state.history,
    draftValue: state.draft,
    refusal: state.refusal,
    checkpointUi: state.checkpointUi,
    undoLabel: options.draftUndo && preview ? preview.label : undoLabel(state.history),
    redoLabel: draftOpen(state) ? null : redoLabel(state.history),
    apply,
    draft: (key: string, text: string) => {
      if (options.fieldValue(current.current.history.project, key) === undefined) return;
      update({ ...current.current, draft: { key, text } });
    },
    commit: (key: string) => {
      const before = current.current;
      const draft = before.draft;
      if (!draft || draft.key !== key) return;
      const value = options.fieldValue(before.history.project, key);
      const call = options.fieldCall(before.history.project, key, draft.text);
      if (value === undefined || !call) return;
      if (draft.text === value) {
        update({ ...before, draft: null, refusal: null });
        return;
      }
      apply(call);
    },
    clearDraft: () => update({ ...current.current, draft: null, refusal: null }),
    undo: () => {
      const before = current.current;
      const draft = before.draft;
      const call = draft && options.fieldCall(before.history.project, draft.key, draft.text);
      const dropsDraft =
        options.draftUndo &&
        call &&
        runOperation(before.history.project, call, options.context()).ok;
      update({
        ...before,
        history: dropsDraft ? before.history : undo(before.history),
        draft: null,
        refusal: null,
      });
    },
    redo: () => {
      const before = current.current;
      if (draftOpen(before)) return;
      update({ ...before, history: redo(before.history), draft: null, refusal: null });
    },
    reset: () => replace(options.start()),
    showEnd: () => replace(options.end()),
    applyCheckpoint: async (checkpoint: DemoCheckpoint): Promise<void> => {
      const nextContext = options.context();
      let history = startHistory(options.start());
      for (const call of checkpoint.calls) history = recordStep(history, call, nextContext);
      context.current = nextContext;
      flushSync(() => update({ history, draft: null, refusal: null, checkpointUi: checkpoint.ui }));
    },
  };
}
