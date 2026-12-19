/**
 * Reverses a library batch for the charts it changed, leaving alone any chart that something
 * newer has changed since, so Undo never overwrites later work.
 */

import type { StoreLocation } from '@openstudio/library/location';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { type ChartWrites, deleteCharts, refileCharts, restoreCharts } from './library-actions';

/** What an Undo wrote, and the charts it left as they are because they changed since. */
export interface Reverted {
  writes: ChartWrites;
  changedSince: string[];
}

/** A chart a move filed, with where it came from and where it went; null is no project. */
export interface MovedChart {
  id: string;
  from: string | null;
  to: string | null;
}

/** A chart a restore brought back, with the revision the restore left it at. */
export interface RestoredChart {
  id: string;
  revision: number;
}

interface Sorted<T> {
  eligible: T[];
  changedSince: string[];
  failures: ChartWrites['failures'];
}

// Reads metadata only. A read that fails is reported for that chart rather than stopping the rest.
async function sortByCurrent<T extends { id: string }>(
  store: ChartStore,
  charts: readonly T[],
  unchanged: (current: ChartMeta, chart: T) => boolean,
): Promise<Sorted<T>> {
  const sorted: Sorted<T> = { eligible: [], changedSince: [], failures: [] };
  for (const chart of charts) {
    try {
      const current = await store.getMeta(chart.id);
      if (current && unchanged(current, chart)) sorted.eligible.push(chart);
      else sorted.changedSince.push(chart.id);
    } catch (cause) {
      sorted.failures.push({ id: chart.id, cause });
    }
  }
  return sorted;
}

function revertedFrom<T>(sorted: Sorted<T>, writes: ChartWrites): Reverted {
  return {
    writes: { done: writes.done, failures: [...sorted.failures, ...writes.failures] },
    changedSince: sorted.changedSince,
  };
}

/**
 * Files moved charts back where they were, for those still in the project the move put them in.
 * @throws StoreUnavailableError when the projects cannot be read.
 * @throws ProjectError, ForbiddenError or a store error when an archived project cannot be
 * unarchived for the move or archived again.
 */
export async function revertMoves(
  store: ChartStore,
  location: StoreLocation,
  moved: readonly MovedChart[],
): Promise<Reverted> {
  const sorted = await sortByCurrent(
    store,
    moved,
    (meta, { to }) => (meta.projectId ?? null) === to,
  );
  const filings = sorted.eligible.map(({ id, from }) => ({ id, projectId: from }));
  return revertedFrom(sorted, await refileCharts(store, location, filings));
}

/** Restores deleted charts that are still in Trash from the deletion at `deletedAt`. */
export async function revertDeletes(
  store: ChartStore,
  location: StoreLocation,
  ids: readonly string[],
  deletedAt: number,
): Promise<Reverted> {
  const charts = ids.map((id) => ({ id }));
  const sorted = await sortByCurrent(store, charts, (meta) => meta.deletedAt === deletedAt);
  const eligible = sorted.eligible.map(({ id }) => id);
  return revertedFrom(sorted, await restoreCharts(store, location, eligible));
}

/** Moves restored charts back to Trash at `now` when nothing has saved them since the restore. */
export async function revertRestores(
  store: ChartStore,
  location: StoreLocation,
  restored: readonly RestoredChart[],
  now: number,
): Promise<Reverted> {
  const sorted = await sortByCurrent(
    store,
    restored,
    (meta, { revision }) => meta.deletedAt === undefined && meta.revision === revision,
  );
  const eligible = sorted.eligible.map(({ id }) => id);
  return revertedFrom(sorted, await deleteCharts(store, location, eligible, now));
}
