/** Describes what is true of a reply's edits now, apart from the answer it gave. */

import type { Transcript, TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { sameJson } from '@openstudio/core/document';
import { isAttachedCopy } from '@openstudio/core/geography/reference';
import type { NamedHistory } from '@openstudio/core/history';
import type { StudioProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';

/** One line beside the original answer, with the history step it may offer. */
export interface ReplyStatus {
  kind: 'applied' | 'undone' | 'redone' | 'partial' | 'stopped' | 'superseded' | 'unverifiable';
  text: string;
  /** The reply's own step is the editor's next Undo or Redo. */
  action?: 'undo' | 'redo';
}

type Answer = Extract<TranscriptEntry, { role: 'assistant' }>;
type Step = {
  before: WeakRef<StudioProject>;
  after: WeakRef<StudioProject>;
  closedEarly?: boolean;
};
type Reversal = NonNullable<Answer['reversal']>;
const markers = { undone: 'Undone', redone: 'Redone', partial: 'Partially applied' };
const SPLIT = 'A later or concurrent edit prevents a safe whole-reply Undo.';

function matches(reference: WeakRef<StudioProject>, candidate: StudioProject) {
  const original = reference.deref();
  return original && (original === candidate || isAttachedCopy(original, candidate));
}

function locate(step: Step, history: NamedHistory) {
  const { past, present, future } = history;
  const pastIndex = past.findIndex(
    ({ project }, index) =>
      matches(step.before, project) && matches(step.after, past[index + 1]?.project ?? present),
  );
  if (pastIndex >= 0) return pastIndex === past.length - 1 ? 'current' : 'past';
  const futureIndex = future.findIndex(
    ({ project }, index) =>
      matches(step.after, project) && matches(step.before, future[index - 1]?.project ?? present),
  );
  if (futureIndex >= 0) return futureIndex === 0 ? 'next' : 'future';
  return 'gone';
}

/** Check only the paths the edit touched. Unchanged branches usually share identity. */
function changesRemain(before: unknown, after: unknown, now: unknown): boolean {
  if (before === after || after === now) return true;
  if (
    isPlainObject(after) &&
    (before === undefined || isPlainObject(before)) &&
    isPlainObject(now)
  ) {
    const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
    return [...keys].every((key) => changesRemain(before?.[key], after[key], now[key]));
  }
  if (
    Array.isArray(before) &&
    Array.isArray(after) &&
    Array.isArray(now) &&
    before.length === after.length &&
    after.length === now.length
  )
    return after.every((item, index) => changesRemain(before[index], item, now[index]));
  return sameJson(before, after) || sameJson(after, now);
}

export const stopCauses = {
  viewer: 'Stopped because another tab took over the chart.',
  edit: 'Stopped because you edited the chart.',
  images: 'Stopped because image sharing was turned off.',
};

/** An ordinary Stop and older saved replies have no specific interruption. */
export function stopCause(message?: string) {
  return Object.values(stopCauses).find((cause) => cause === message);
}

function stoppedText(entry: Answer) {
  const count = entry.changes.length;
  const stopped = stopCause(entry.error) ?? 'Stopped.';
  if (!count) return `${stopped} Nothing changed.`;
  return count === 1
    ? `${stopped} 1 change was applied.`
    : `${stopped} ${count} changes were applied.`;
}

/** Derives the reply's present status from the two neighbors of each recorded step. */
export function replyStatus(
  entry: Answer,
  history: NamedHistory,
  steps: readonly Step[],
  reversal?: Reversal,
): ReplyStatus {
  const stopped = entry.status === 'stopped';
  const ending = stopped ? stoppedText(entry) : '';
  const prefix = ending ? `${ending} · ` : '';
  if (!steps.length && entry.reversal && entry.changes.length)
    return { kind: entry.reversal, text: prefix + markers[entry.reversal] };
  if (!steps.length)
    return { kind: stopped && !entry.changes.length ? 'stopped' : 'unverifiable', text: ending };
  const positions = steps.map((step) => locate(step, history));
  const undone = positions.every(
    (p) => p === 'next' || p === 'future' || (p === 'gone' && reversal === 'undone'),
  );
  if (undone)
    return {
      kind: 'undone',
      text: `${prefix}Undone`,
      ...(positions.length === 1 &&
        !steps[0].closedEarly &&
        positions[0] === 'next' && { action: 'redo' }),
    };
  if (positions.length > 1 || steps[0].closedEarly) {
    const partial =
      entry.status !== 'done' ||
      positions.some((p) => p === 'next' || p === 'future' || p === 'gone');
    return {
      kind: partial ? 'partial' : 'applied',
      text: prefix + (partial ? 'Partially applied. ' : '') + SPLIT,
    };
  }
  const current = positions[0] === 'current';
  const before = steps[0].before.deref();
  const after = steps[0].after.deref();
  if (!current && (!before || !after || !changesRemain(before, after, history.present))) {
    const marker = positions[0] === 'gone' && reversal === 'redone' ? 'Redone · ' : '';
    return { kind: 'superseded', text: `${prefix}${marker}Superseded` };
  }
  const action = current ? { action: 'undo' as const } : {};
  if (reversal) return { kind: 'redone', text: `${prefix}Redone`, ...action };
  if (stopped) return { kind: 'stopped', text: ending, ...action };
  if (entry.status !== 'done') return { kind: 'partial', text: 'Partially applied', ...action };
  return { kind: 'applied', text: 'Applied', ...action };
}

/** Session-only step identities. Neither the answers nor this index retain chart snapshots. */
export class ReplySteps {
  private steps = new Map<string, Step[]>();
  private imports = new Map<string, { step: Step; text: string }>();
  private reversals = new Map<string, Reversal>();
  private lastHistory?: WeakRef<NamedHistory>;
  private transcript?: Transcript;
  private statuses = new Map<string, ReplyStatus>();

  /** A group closed elsewhere before completion no longer guarantees a whole-reply undo. */
  finish(id: string, history: NamedHistory) {
    const steps = this.steps.get(id);
    if (steps?.length === 1 && !history.group && locate(steps[0], history) === 'current')
      steps[0].closedEarly = true;
  }

  record(id: string, history: NamedHistory, extended: boolean) {
    const before = history.past.at(-1)?.project;
    const steps = this.steps.get(id) ?? [];
    if (extended) steps.pop();
    if (before && history.group)
      steps.push({ before: new WeakRef(before), after: new WeakRef(history.present) });
    this.steps.set(id, steps);
    this.reversals.delete(id);
    this.lastHistory = undefined;
  }

  /** The divider remains after the author clears the continuation. */
  recordImport(id: string, text: string, before: StudioProject, after: StudioProject) {
    this.imports.set(id, {
      text,
      step: { before: new WeakRef(before), after: new WeakRef(after) },
    });
  }

  /** Saves only changes to historical markers, never their live actions. */
  withReversals(transcript: Transcript, history: NamedHistory): Transcript {
    this.read(transcript, history);
    let changed = false;
    const entries = transcript.entries.map((entry) => {
      if (entry.role === 'divider') {
        const receipt = this.imports.get(entry.id);
        if (!receipt) return entry;
        const position = locate(receipt.step, history);
        if (position === 'gone') return entry;
        const text =
          position === 'next' || position === 'future'
            ? `${receipt.text} Import undone.`
            : receipt.text;
        if (entry.text === text) return entry;
        changed = true;
        return { ...entry, text };
      }
      if (entry.role !== 'assistant' || !this.steps.has(entry.id)) return entry;
      const reversal = this.reversals.get(entry.id);
      if (entry.reversal === reversal) return entry;
      changed = true;
      const { reversal: previous, ...answer } = entry;
      return reversal ? { ...answer, reversal } : answer;
    });
    return changed ? { entries } : transcript;
  }

  read(transcript: Transcript, history: NamedHistory) {
    if (this.lastHistory?.deref() === history && this.transcript === transcript)
      return this.statuses;
    const statuses = new Map<string, ReplyStatus>();
    const changed = this.lastHistory?.deref() !== history;
    for (const entry of transcript.entries) {
      if (
        entry.role !== 'assistant' ||
        entry.status === 'running' ||
        (!entry.changes.length && entry.status !== 'stopped')
      )
        continue;
      const previous = this.statuses.get(entry.id);
      if (!changed && previous) {
        statuses.set(entry.id, previous);
        continue;
      }
      const steps = this.steps.get(entry.id) ?? [];
      for (const step of steps) {
        // Replace the weak identity before the detached map can be collected.
        for (const key of ['before', 'after'] as const) {
          const original = step[key].deref();
          if (original && isAttachedCopy(original, history.present))
            step[key] = new WeakRef(history.present);
        }
      }
      const status = replyStatus(entry, history, steps, this.reversals.get(entry.id));
      if (status.kind === 'undone' || status.kind === 'redone')
        this.reversals.set(entry.id, status.kind);
      else if (steps.length > 1) {
        if (status.kind === 'partial') this.reversals.set(entry.id, 'partial');
        else this.reversals.delete(entry.id);
      }
      statuses.set(entry.id, status);
    }
    this.lastHistory = new WeakRef(history);
    this.transcript = transcript;
    this.statuses = statuses;
    return statuses;
  }
}
