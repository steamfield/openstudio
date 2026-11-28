import type { StudioProject } from './project';

/**
 * Named undo history: each step remembers the label of the operation that
 * made it, so Undo and Redo can say what they will do. Keeps the last 100
 * steps, and an identical project is never a step.
 */

const MAX_HISTORY_STEPS = 100;

/** A project on either side of the present, with the label of the change between it and its neighbor. */
export interface HistoryEntry {
  /** The project before (in `past`) or after (in `future`) the labelled change. */
  project: StudioProject;
  /** The label of the change between this project and its neighbor. */
  label: string;
}

/** The document and its named undo history, oldest past entry first, next future entry first. */
export interface NamedHistory {
  past: HistoryEntry[];
  present: StudioProject;
  future: HistoryEntry[];
}

/**
 * `history` with `project` as the present after the change `label`, clearing
 * the future and keeping the last 100 steps; `history` itself when `project`
 * equals the present.
 */
export function recordOperation(
  history: NamedHistory,
  project: StudioProject,
  label: string,
): NamedHistory {
  if (history.present === project || JSON.stringify(history.present) === JSON.stringify(project))
    return history;
  return {
    past: [...history.past, { project: history.present, label }].slice(-MAX_HISTORY_STEPS),
    present: project,
    future: [],
  };
}

/** `history` one step back, or `history` itself when there is nothing to undo. */
export function undoHistory(history: NamedHistory): NamedHistory {
  const entry = history.past.at(-1);
  if (!entry) return history;
  return {
    past: history.past.slice(0, -1),
    present: entry.project,
    future: [{ project: history.present, label: entry.label }, ...history.future],
  };
}

/** `history` one step forward, or `history` itself when there is nothing to redo. */
export function redoHistory(history: NamedHistory): NamedHistory {
  const entry = history.future[0];
  if (!entry) return history;
  return {
    past: [...history.past, { project: history.present, label: entry.label }],
    present: entry.project,
    future: history.future.slice(1),
  };
}

/** The label of the change Undo reverts, or null when there is nothing to undo. */
export function undoLabel(history: NamedHistory): string | null {
  return history.past.at(-1)?.label ?? null;
}

/** The label of the change Redo applies again, or null when there is nothing to redo. */
export function redoLabel(history: NamedHistory): string | null {
  return history.future[0]?.label ?? null;
}
