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
  /** Consequence shown while the change is current, including after Redo. */
  notice?: string;
}

/** The document and its named undo history, oldest past entry first, next future entry first. */
export interface NamedHistory {
  past: HistoryEntry[];
  present: StudioProject;
  future: HistoryEntry[];
  /** The open edit group owning the newest past entry. */
  group?: string;
}

/**
 * `history` with `project` as the present after the change `label`, clearing
 * the future and keeping the last 100 steps; `history` itself when `project`
 * equals the present.
 * @throws {TypeError} When a project cannot be serialized for comparison.
 */
export function recordOperation(
  history: NamedHistory,
  project: StudioProject,
  label: string,
  group?: string,
  notice?: string,
): NamedHistory {
  if (history.present === project || JSON.stringify(history.present) === JSON.stringify(project))
    return history;
  const last = history.past.at(-1);
  if (group !== undefined && group === history.group && last) {
    const past = history.past.slice(0, -1);
    if (last.project === project || JSON.stringify(last.project) === JSON.stringify(project))
      return { past, present: project, future: [] };
    return {
      past: [...past, { project: last.project, label }],
      present: project,
      future: [],
      group,
    };
  }
  return {
    past: [...history.past, { project: history.present, label, ...(notice && { notice }) }].slice(
      -MAX_HISTORY_STEPS,
    ),
    present: project,
    future: [],
    ...(group !== undefined && { group }),
  };
}

/** `history` one step back, closing its edit group. @throws Never. */
export function undoHistory(history: NamedHistory): NamedHistory {
  const entry = history.past.at(-1);
  if (!entry) return closeGroup(history);
  return {
    past: history.past.slice(0, -1),
    present: entry.project,
    future: [{ ...entry, project: history.present }, ...history.future],
  };
}

/** `history` one step forward, closing its edit group. @throws Never. */
export function redoHistory(history: NamedHistory): NamedHistory {
  const entry = history.future[0];
  if (!entry) return closeGroup(history);
  return {
    past: [...history.past, { ...entry, project: history.present }],
    present: entry.project,
    future: history.future.slice(1),
  };
}

/**
 * Removes an open edit group without recording a project change.
 * When `group` is given, closes only a matching open group.
 * @throws Never.
 */
export function closeGroup(history: NamedHistory, group?: string): NamedHistory {
  if (history.group === undefined) return history;
  if (group !== undefined && history.group !== group) return history;
  return { past: history.past, present: history.present, future: history.future };
}

/** Opens `group` again on the newest step, so its next edit extends that step. @throws Never. */
export function reopenGroup(history: NamedHistory, group: string): NamedHistory {
  return history.past.length ? { ...history, group } : history;
}

/** The label of the change Undo reverts, or null when there is nothing to undo. @throws Never. */
export function undoLabel(history: NamedHistory): string | null {
  return history.past.at(-1)?.label ?? null;
}

/** The label of the change Redo applies again, or null when there is nothing to redo. @throws Never. */
export function redoLabel(history: NamedHistory): string | null {
  return history.future[0]?.label ?? null;
}
