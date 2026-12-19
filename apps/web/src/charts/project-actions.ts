/**
 * Project administration over the current chart library: create, change, and delete a project
 * keeping its charts or moving them to Trash, with an Undo that brings back the same project.
 */

import type { StoreLocation } from '@openstudio/library/location';
import type { LibraryProject, ProjectPatch } from '@openstudio/library/projects';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { type BatchResult, type ChartTitles, chartCount, describeSkipped } from './bulk-actions';
import { revertDeletes, revertMoves } from './bulk-undo';
import {
  type ChartWrites,
  createProject,
  deleteCharts,
  removeProject,
  restoreCharts,
  restoreProject,
  updateProject,
} from './library-actions';

/**
 * Creates a project with a unique one-line name and an optional note.
 * @throws ProjectError for a blank, multi-line, too long or duplicate name or note.
 * @throws StoreFullError or StoreUnavailableError when the store cannot save it.
 */
export function createLibraryProject(
  store: ChartStore,
  location: StoreLocation,
  input: { name: string; note?: string },
): Promise<LibraryProject> {
  return createProject(store, location, input);
}

/**
 * Renames, re-notes, archives or unarchives a project.
 * @throws ProjectError for invalid input, a duplicate name or a project that no longer exists.
 * @throws ForbiddenError when the member did not create the project and is not an admin.
 * @throws StoreFullError or StoreUnavailableError when the store cannot save it.
 */
export function updateLibraryProject(
  store: ChartStore,
  location: StoreLocation,
  id: string,
  patch: ProjectPatch,
): Promise<LibraryProject> {
  return updateProject(store, location, id, patch);
}

interface Deletion {
  project: LibraryProject;
  receipt: string;
  members: readonly ChartMeta[];
  trashed: ChartWrites;
  deletedAt: number;
  titles: ChartTitles;
}

/**
 * Deletes a project. Its live charts stay, in no project, or with `trash` move to Trash except
 * those open in another tab, which are named and stay in no project. Undo brings back the same
 * project and refiles every member nothing has filed elsewhere since, Trash included.
 * @throws ProjectError when the project no longer exists.
 * @throws ForbiddenError when the member did not create the project and is not an admin.
 * @throws StoreFullError or StoreUnavailableError when the store cannot list the charts or save
 * the change. Charts trashed before a failed removal are restored first.
 */
export async function deleteLibraryProject(
  store: ChartStore,
  location: StoreLocation,
  project: LibraryProject,
  trash: boolean,
): Promise<BatchResult> {
  const members = (await store.list({ includeDeleted: true })).filter(
    (chart) => chart.projectId === project.id,
  );
  const live = members.filter((chart) => chart.deletedAt === undefined).map(({ id }) => id);
  const deletedAt = Date.now();
  const trashed = trash
    ? await deleteCharts(store, location, live, deletedAt)
    : { done: [], failures: [] };
  const receipt = await removeOrUntrash(store, location, project.id, trashed);
  const titles = new Map(members.map(({ id, title }) => [id, title]));
  const deletion = { project, receipt, members, trashed, deletedAt, titles };
  return {
    message: deletionMessage(deletion, live.length, trash, location),
    failed: trashed.failures.map(({ id }) => id),
    undo: () => undoDeletion(store, location, deletion),
  };
}

async function removeOrUntrash(
  store: ChartStore,
  location: StoreLocation,
  id: string,
  trashed: ChartWrites,
): Promise<string> {
  try {
    return await removeProject(store, location, id);
  } catch (cause) {
    // The project is still there, so its charts go back with their filing intact.
    await restoreCharts(store, location, trashed.done);
    throw cause;
  }
}

function deletionMessage(
  { project, trashed, titles }: Deletion,
  liveCount: number,
  trash: boolean,
  location: StoreLocation,
): string {
  if (!trash) {
    if (!liveCount) return `Deleted ${project.name}.`;
    const verb = liveCount === 1 ? 'is' : 'are';
    return `Deleted ${project.name}. Its ${chartCount(liveCount)} ${verb} in no project now.`;
  }
  const sentences = [
    `Deleted ${project.name} and moved ${chartCount(trashed.done.length)} to Trash.`,
    ...describeSkipped(trashed.failures, [], titles, location),
  ];
  if (trashed.failures.length) sentences.push('Charts left out are in no project now.');
  return sentences.join(' ');
}

async function undoDeletion(
  store: ChartStore,
  location: StoreLocation,
  { receipt, members, trashed, deletedAt, titles }: Deletion,
): Promise<BatchResult> {
  const restored = await restoreProject(store, location, receipt);
  const untrashed = await revertDeletes(store, location, trashed.done, deletedAt);
  // Removal left every member in no project; one filed elsewhere since stays where it is.
  const unfiled = members.map(({ id }) => ({ id, from: restored.id, to: null }));
  const refiled = await revertMoves(store, location, unfiled);
  const failures = [...untrashed.writes.failures, ...refiled.writes.failures];
  const total = refiled.writes.done.length + refiled.writes.failures.length;
  const count = total === refiled.writes.done.length ? '' : `${refiled.writes.done.length} of `;
  const sentences = [
    total
      ? `Restored ${restored.name} with ${count}${chartCount(total)}.`
      : `Restored ${restored.name}.`,
    ...describeSkipped(
      failures,
      [...untrashed.changedSince, ...refiled.changedSince],
      titles,
      location,
    ),
  ];
  return { message: sentences.join(' '), failed: [...new Set(failures.map(({ id }) => id))] };
}
