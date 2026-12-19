/** Coordinates selection writes and retains each result for the notice and Undo. */

import { StaleWriteError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import { EXAMPLES_ID, ProjectError } from '@openstudio/library/projects';
import type { ChartStore } from '@openstudio/library/types';
import {
  assertDestination,
  deleteChart,
  fileChart,
  purgeSelection,
  restoreChart,
} from './library-actions';
import { announceChartWrite, announceProjectsChanged } from './library-events';

/** One chart a batch write left unchanged, with the error that stopped it. */
export interface ChartWriteFailure {
  id: string;
  cause: unknown;
}

/** The charts a batch write changed, in order, and the ones it could not. */
export interface ChartWrites {
  done: string[];
  failures: ChartWriteFailure[];
}

/** A chart and the project it should be filed in, null for no project. */
export interface ChartFiling {
  undoFrom: string | null;
  id: string;
  projectId: string | null;
}

// One at a time, so a failure part way through leaves every earlier write in place and reported.
async function writeEach(
  ids: readonly string[],
  write: (id: string) => Promise<void>,
): Promise<ChartWrites> {
  const writes: ChartWrites = { done: [], failures: [] };
  for (const id of ids) {
    try {
      await write(id);
      writes.done.push(id);
    } catch (cause) {
      writes.failures.push({ id, cause });
    }
  }
  return writes;
}

/**
 * Files charts in one project, or in none, without the edit lock or reading their bodies, so a
 * chart open in another tab moves too.
 * @throws ProjectError when the destination is malformed, missing or archived; nothing moves.
 * @throws StoreUnavailableError when the projects cannot be read.
 */
export async function moveCharts(
  store: ChartStore,
  location: StoreLocation,
  ids: readonly string[],
  projectId: string | null,
): Promise<ChartWrites> {
  await assertDestination(store, projectId);
  const writes = await writeEach(ids, (id) => fileChart(store, id, projectId));
  if (writes.done.length) announceProjectsChanged(location);
  return writes;
}

/**
 * Restores eligible filings without changing any archive setting. If the original project
 * was deleted, the chart returns to no project.
 * @throws StoreUnavailableError when the project list cannot be read.
 */
export async function refileCharts(
  store: ChartStore,
  location: StoreLocation,
  filings: readonly ChartFiling[],
): Promise<ChartWrites> {
  const projects = new Set((await store.projects.list()).map((p) => p.id));
  projects.add(EXAMPLES_ID);
  const byId = new Map(filings.map((f) => [f.id, f]));
  const writes = await writeEach([...byId.keys()], async (id) => {
    const filing = byId.get(id);
    if (!filing) throw new ProjectError('Missing chart filing.');
    const { projectId, undoFrom } = filing;
    await fileChart(store, id, projectId && projects.has(projectId) ? projectId : null, undoFrom);
  });
  if (writes.done.length) announceProjectsChanged(location);
  return writes;
}

/**
 * Moves charts to Trash at `now`, skipping each chart another tab has open.
 * @returns Failures carry ChartLockedError for a chart open elsewhere, ChartNotFoundError for a
 * missing one, or the store's error.
 */
export function deleteCharts(
  store: ChartStore,
  location: StoreLocation,
  ids: readonly string[],
  now: number,
): Promise<ChartWrites> {
  return writeEach(ids, (id) => deleteChart(store, id, now, location));
}

/**
 * Brings charts back from Trash into the projects they were filed in.
 * @returns Failures carry ChartNotFoundError for a missing chart or the store's error.
 */
export function restoreCharts(
  store: ChartStore,
  location: StoreLocation,
  ids: readonly string[],
): Promise<ChartWrites> {
  return writeEach(ids, (id) => restoreChart(store, id, location));
}

/**
 * Removes the confirmed deleted charts for good, fenced to exactly those ids. A chart that is
 * live again, here or in another tab, is never removed.
 * @returns Failures carry StaleWriteError for a chart that is no longer in Trash, or the store's
 * error (ForbiddenError where only admins may remove charts for good) for every chart, or the
 * read error for a chart whose removal could not be checked.
 */
export async function purgeCharts(
  store: ChartStore,
  location: StoreLocation,
  ids: readonly string[],
): Promise<ChartWrites> {
  const writes: ChartWrites = { done: [], failures: [] };
  try {
    await purgeSelection(store, ids);
  } catch (cause) {
    return { done: [], failures: ids.map((id) => ({ id, cause })) };
  }
  for (const id of ids) {
    try {
      const left = await store.getMeta(id);
      if (!left) writes.done.push(id);
      else
        writes.failures.push({
          id,
          cause: new StaleWriteError('This chart is no longer in Trash.', left),
        });
    } catch (cause) {
      writes.failures.push({ id, cause });
    }
  }
  for (const id of writes.done) announceChartWrite(id, null, location);
  return writes;
}
