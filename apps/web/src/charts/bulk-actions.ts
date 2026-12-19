/**
 * Applies one library action to a whole selection, independent of the rows on screen, and
 * reports it in one sentence with one Undo for the charts it changed.
 */

import type { StoreLocation } from '@openstudio/library/location';
import { EXAMPLES_ID } from '@openstudio/library/projects';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import {
  type ChartWriteFailure,
  type ChartWrites,
  deleteCharts,
  moveCharts,
  purgeCharts,
  restoreCharts,
} from './batch-writes';
import {
  type RestoredChart,
  type Reverted,
  revertDeletes,
  revertMoves,
  revertRestores,
} from './bulk-undo';
import { ChartLockedError } from './library-actions';
import { libraryFailureDetail } from './library-failure';

/** The notice for a batch: what changed, what failed by title, and the Undo when anything changed. */
export interface BatchResult {
  message: string;
  /** Ids of the charts the action could not change. */
  failed: string[];
  /** Reverses only the charts this action changed; absent when it changed none. */
  undo?: () => Promise<BatchResult>;
}

/** What to do with every selected chart. */
export type BatchAction =
  { kind: 'move'; projectId: string | null } | { kind: 'delete' | 'restore' | 'purge' };

/** Chart titles by id, for naming charts in a notice. */
export type ChartTitles = ReadonlyMap<string, string>;

interface Summary {
  verbed: string;
  tail: string;
}

const TRASHED: Summary = { verbed: 'Moved', tail: ' to Trash' };
const TRASHED_AGAIN: Summary = { verbed: 'Moved', tail: ' back to Trash' };
const RESTORED: Summary = { verbed: 'Restored', tail: '' };
const MOVED_BACK: Summary = { verbed: 'Moved', tail: ' back' };
const PURGED: Summary = { verbed: 'Removed', tail: ' for good' };

/** "1 chart" or "3 charts". */
export function chartCount(count: number): string {
  return `${count} chart${count === 1 ? '' : 's'}`;
}

function summarize(done: number, total: number, { verbed, tail }: Summary): string {
  if (total === 0) return '';
  const count = done === total ? chartCount(total) : `${done} of ${chartCount(total)}`;
  return `${verbed} ${count}${tail}.`;
}

function titleList(ids: readonly string[], titles: ChartTitles): string {
  return ids.map((id) => titles.get(id) ?? id).join(', ');
}

/**
 * The sentences naming charts a batch skipped: those open in another tab, those that failed for
 * another reason with the reason, and those left alone because they changed since. Unexpected
 * errors get a fixed sentence and are logged.
 */
export function describeSkipped(
  failures: readonly ChartWriteFailure[],
  changedSince: readonly string[],
  titles: ChartTitles,
  location: StoreLocation,
): string[] {
  const generic = libraryFailureDetail(undefined, location);
  const locked = failures.filter(({ cause }) => cause instanceof ChartLockedError);
  const byDetail = new Map<string, string[]>();
  for (const { id, cause } of failures) {
    if (cause instanceof ChartLockedError) continue;
    const detail = libraryFailureDetail(cause, location);
    if (detail === generic) console.error('A library action failed for one chart.', cause);
    byDetail.set(detail, [...(byDetail.get(detail) ?? []), id]);
  }
  const sentences: string[] = [];
  if (locked.length) {
    const verb = locked.length === 1 ? 'is' : 'are';
    const ids = locked.map(({ id }) => id);
    sentences.push(`${locked.length} ${verb} open in another tab: ${titleList(ids, titles)}.`);
  }
  for (const [detail, ids] of byDetail) sentences.push(`${titleList(ids, titles)}: ${detail}`);
  if (changedSince.length) {
    const one = changedSince.length === 1;
    const rest = one ? 'was left as it is' : 'were left as they are';
    sentences.push(
      `${changedSince.length} changed since and ${rest}: ${titleList(changedSince, titles)}.`,
    );
  }
  return sentences;
}

function report(
  writes: ChartWrites,
  summary: Summary,
  context: { titles: ChartTitles; location: StoreLocation },
  undo?: () => Promise<BatchResult>,
  changedSince: readonly string[] = [],
): BatchResult {
  const total = writes.done.length + writes.failures.length;
  const sentences = [
    summarize(writes.done.length, total, summary),
    ...describeSkipped(writes.failures, changedSince, context.titles, context.location),
  ].filter(Boolean);
  return {
    message: sentences.join(' '),
    failed: writes.failures.map(({ id }) => id),
    ...(undo && writes.done.length ? { undo } : {}),
  };
}

function reportUndo(
  reverted: Reverted,
  summary: Summary,
  context: { titles: ChartTitles; location: StoreLocation },
): BatchResult {
  return report(reverted.writes, summary, context, undefined, reverted.changedSince);
}

async function destinationName(store: ChartStore, projectId: string | null): Promise<string> {
  if (projectId === null) return 'No project';
  if (projectId === EXAMPLES_ID) return 'Examples';
  const project = (await store.projects.list()).find(({ id }) => id === projectId);
  return project?.name ?? 'the project';
}

/**
 * Moves, deletes, restores or permanently removes every chart in `charts`, one at a time, and
 * reports successes and failures by title in one result. A move needs no edit lock; a delete
 * skips charts open in another tab; a permanent removal touches only selected charts still in
 * Trash and has no Undo.
 * @throws ProjectError when a move's destination is malformed, missing or archived; nothing moves.
 * @throws StoreUnavailableError when a move cannot read the projects.
 */
export async function actOnCharts(
  store: ChartStore,
  location: StoreLocation,
  charts: readonly ChartMeta[],
  action: BatchAction,
): Promise<BatchResult> {
  const selected = [...new Map(charts.map((chart) => [chart.id, chart])).values()];
  const ids = selected.map(({ id }) => id);
  const context = { titles: new Map(selected.map(({ id, title }) => [id, title])), location };
  if (action.kind === 'move') return moveSelection(store, selected, action.projectId, context);
  if (action.kind === 'delete') return deleteSelection(store, ids, context);
  if (action.kind === 'restore') return restoreSelection(store, ids, context);
  return report(await purgeCharts(store, location, ids), PURGED, context);
}

async function moveSelection(
  store: ChartStore,
  selected: readonly ChartMeta[],
  projectId: string | null,
  context: { titles: ChartTitles; location: StoreLocation },
): Promise<BatchResult> {
  const ids = selected.map(({ id }) => id);
  const name = await destinationName(store, projectId);
  const writes = await moveCharts(store, context.location, ids, projectId);
  const moved = selected
    .filter(({ id }) => writes.done.includes(id))
    .map(({ id, projectId: from }) => ({ id, from: from ?? null, to: projectId }));
  const undo = async () =>
    reportUndo(await revertMoves(store, context.location, moved), MOVED_BACK, context);
  return report(writes, { verbed: 'Moved', tail: ` to ${name}` }, context, undo);
}

async function deleteSelection(
  store: ChartStore,
  ids: readonly string[],
  context: { titles: ChartTitles; location: StoreLocation },
): Promise<BatchResult> {
  const deletedAt = Date.now();
  const writes = await deleteCharts(store, context.location, ids, deletedAt);
  const undo = async () =>
    reportUndo(
      await revertDeletes(store, context.location, writes.done, deletedAt),
      RESTORED,
      context,
    );
  return report(writes, TRASHED, context, undo);
}

async function restoreSelection(
  store: ChartStore,
  ids: readonly string[],
  context: { titles: ChartTitles; location: StoreLocation },
): Promise<BatchResult> {
  const writes = await restoreCharts(store, context.location, ids);
  // The revision after the restore tells Undo whether anything has saved the chart since.
  const restored: RestoredChart[] = [];
  for (const id of writes.done) {
    // A chart whose metadata cannot be read now is left out of Undo, so Undo never trashes it blind.
    const meta = await store.getMeta(id).catch((error: unknown) => {
      console.error('Could not check the restored chart for Undo.', error);
      return null;
    });
    if (meta) restored.push({ id, revision: meta.revision });
  }
  const undo = async () =>
    reportUndo(
      await revertRestores(store, context.location, restored, Date.now()),
      TRASHED_AGAIN,
      context,
    );
  return report(writes, RESTORED, context, undo);
}
