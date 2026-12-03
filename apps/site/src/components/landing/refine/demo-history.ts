/**
 * A demo's undo history, as the editor keeps it: the current project and,
 * for each step back, the project before it and the label the Undo button
 * names it by. Every change goes through `runOperation`, so the labels are the
 * operations' own. Pure, so the refine and annotate islands and their server
 * renders share it.
 */
import {
  type demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
} from '../../../lib/studio-demo';

/** The ids and clock a demo's operations run with, as `demoContext` makes them. */
export type OperationContext = ReturnType<typeof demoContext>;

/** One step back: the project before a change and that change's Undo label. */
export type UndoStep = { project: StudioProject; label: string };

/** The project now, and the steps that led to it, oldest first. */
export type DemoHistory = { project: StudioProject; past: readonly UndoStep[] };

/** What recording a change gives: the longer history, or the operation's refusal message. */
export type RecordResult = { ok: true; history: DemoHistory } | { ok: false; message: string };

/** A history with nothing to undo. */
export function startHistory(project: StudioProject): DemoHistory {
  return { project, past: [] };
}

/** Runs `call` on the current project and records it as one Undo step. */
export function record(
  history: DemoHistory,
  call: OperationCall,
  context: OperationContext,
): RecordResult {
  const result = runOperation(history.project, call, context);
  if (!result.ok) return result;
  return {
    ok: true,
    history: {
      project: result.project,
      past: [...history.past, { project: history.project, label: result.label }],
    },
  };
}

/** The history one step back; unchanged when there is nothing to undo. */
export function undo(history: DemoHistory): DemoHistory {
  const last = history.past.at(-1);
  if (!last) return history;
  return { project: last.project, past: history.past.slice(0, -1) };
}

/** The label of the step Undo would take back, or null when there is none. */
export function undoLabel(history: DemoHistory): string | null {
  return history.past.at(-1)?.label ?? null;
}

/** A demo's script edits failed to apply: the sample or an operation changed under it. */
export class DemoScriptError extends Error {
  override name = 'DemoScriptError';
}

/**
 * Records one step of a demo's script.
 * @throws {DemoScriptError} When the operation refuses, naming it and its message.
 */
export function recordStep(
  history: DemoHistory,
  call: OperationCall,
  context: OperationContext,
): DemoHistory {
  const result = record(history, call, context);
  if (!result.ok) {
    throw new DemoScriptError(
      `The demo's ${call.name} step was refused: ${result.message} Update the section's script to match the operation.`,
    );
  }
  return result.history;
}

/**
 * The history after running `calls` in order from `project`.
 * @throws {DemoScriptError} When an operation refuses, naming it and its message.
 */
export function playCalls(
  project: StudioProject,
  calls: readonly OperationCall[],
  context: OperationContext,
): DemoHistory {
  return calls.reduce((history, call) => recordStep(history, call, context), startHistory(project));
}
