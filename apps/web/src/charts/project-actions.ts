/**
 * Project administration over the current chart library: create, change, and delete a project
 * keeping its charts or moving them to Trash, with an Undo that brings back the same project.
 */

import type { StoreLocation } from '@openstudio/library/location';
import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { type ChartWriteFailure, type ChartWrites, deleteCharts } from './batch-writes';
import { type BatchResult, type ChartTitles, chartCount, describeSkipped } from './bulk-actions';
import { type Reverted, revertDeletes, revertMoves } from './bulk-undo';
import { removeProject, restoreProject } from './library-actions';

export {
  /**
   * Creates a project with a unique one-line name and an optional note.
   * @throws ProjectError for a blank, multi-line, too long or duplicate name or note.
   * @throws StoreFullError or StoreUnavailableError when the store cannot save it.
   */
  createProject as createLibraryProject,
  /**
   * Renames, re-notes, archives or unarchives a project.
   * @throws ProjectError for invalid input, a duplicate name or a project that no longer exists.
   * @throws ForbiddenError when the member did not create the project and is not an admin.
   * @throws StoreFullError or StoreUnavailableError when the store cannot save it.
   */
  updateProject as updateLibraryProject,
} from './library-actions';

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
 * the change. Removal must succeed before any charts are trashed.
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
  const receipt = await removeProject(store, location, project.id);
  const deletedAt = Date.now();
  const trashed = trash
    ? await deleteCharts(store, location, live, deletedAt)
    : { done: [], failures: [] };
  const titles = new Map(members.map(({ id, title }) => [id, title]));
  const deletion = { project, receipt, members, trashed, deletedAt, titles };
  return {
    message: deletionMessage(deletion, live.length, trash, location),
    failed: trashed.failures.map(({ id }) => id),
    undo: () => undoDeletion(store, location, deletion),
  };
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
  // The receipt is spent once the project is back, so from here every outcome is reported.
  const restored = await restoreProject(store, location, receipt);
  const untrashed = await revertDeletes(store, location, trashed.done, deletedAt);
  // Removal left every member in no project; one filed elsewhere since stays where it is.
  const unfiled = members.map(({ id }) => ({ id, from: restored.id, to: null }));
  const refiled = await revertMoves(store, location, unfiled).catch(
    (cause: unknown): Reverted => ({
      writes: { done: [], failures: members.map(({ id }) => ({ id, cause })) },
      changedSince: [],
    }),
  );
  const failures = new Map<string, ChartWriteFailure>();
  for (const failure of [...untrashed.writes.failures, ...refiled.writes.failures])
    if (!failures.has(failure.id)) failures.set(failure.id, failure);
  const recovered = refiled.writes.done.filter((id) => !failures.has(id));
  // A member taken out of Trash by hand since needed only refiling, which Undo did.
  const changedSince = new Set(
    [
      ...untrashed.changedSince.filter((id) => !recovered.includes(id)),
      ...refiled.changedSince,
    ].filter((id) => !failures.has(id)),
  );
  const total = recovered.length + failures.size;
  const count = failures.size ? `${recovered.length} of ` : '';
  const sentences = [
    total
      ? `Restored ${restored.name} with ${count}${chartCount(total)}.`
      : `Restored ${restored.name}.`,
    ...describeSkipped([...failures.values()], [...changedSince], titles, location),
  ];
  return { message: sentences.join(' '), failed: [...failures.keys()] };
}
