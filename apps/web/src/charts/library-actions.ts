/**
 * Persists new charts, applies library actions to stored records and remembers, per store, the
 * charts the author just duplicated or imported so the library can point them out. Every chart
 * and filing write the library's actions make goes through this module, which tells other tabs.
 */

import { ProjectFormatError } from '@openstudio/core/errors';
import { applyOperation } from '@openstudio/core/operations/apply';
import {
  parseProject,
  type StudioProject,
  serializeProject,
  serializeProjectWithSize,
} from '@openstudio/core/project';
import { newChartMeta, recordFor, withThumbnail } from '@openstudio/library/chart-record';
import { ChartNotFoundError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import {
  EXAMPLES_ID,
  type LibraryProject,
  ProjectError,
  type ProjectPatch,
} from '@openstudio/library/projects';
import type { ChartMeta, ChartRecord, ChartStore } from '@openstudio/library/types';
import { isChartOwnedElsewhere } from './chart-lock';
import { announceChartWrite, announceProjectsChanged } from './library-events';

const LOCKED_CHART_MESSAGE = 'This chart is open in another tab. Close it there first.';

/** A chart another tab has open, which a rename or delete here would pull out from under it. */
export class ChartLockedError extends Error {
  override name = 'ChartLockedError';
}

async function assertUnlockedElsewhere(id: string): Promise<void> {
  if (await isChartOwnedElsewhere(id)) throw new ChartLockedError(LOCKED_CHART_MESSAGE);
}

async function readLiveChart(store: ChartStore, id: string): Promise<ChartRecord> {
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined) throw new ChartNotFoundError(id);
  return record;
}

function readProject({ meta, body }: ChartRecord): StudioProject {
  if (meta.status === 'newer') {
    throw new ProjectFormatError(
      meta.statusReason ?? 'Saved by a newer OpenStudio. Update this install to open it.',
    );
  }
  if (meta.status === 'damaged') {
    throw new ProjectFormatError(
      meta.statusReason ?? "This chart's file is damaged and cannot be opened here.",
    );
  }
  return parseProject(body);
}

function withTitle(project: StudioProject, title: string, now: number): StudioProject {
  const renamed = applyOperation(
    project,
    { name: 'document.rename', input: { title } },
    { now: () => now, newId: () => crypto.randomUUID() },
  );
  if (!renamed.ok) throw new ProjectFormatError(renamed.message, { cause: renamed.cause });
  return renamed.project;
}

function putNewChart(store: ChartStore, body: string, meta: ChartMeta) {
  return store.put({ meta, body }, { expectedRevision: null });
}

/**
 * Stores a project as a new chart with its thumbnail, without telling other tabs, for callers
 * that create many charts and announce once at the end.
 * @throws ImportRefusedError or TypeError when the project cannot be serialized within the size limit.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot save the chart.
 */
export function insertChart(
  store: ChartStore,
  project: StudioProject,
  now: number,
): Promise<ChartMeta> {
  const { body, bytes } = serializeProjectWithSize(project);
  return putNewChart(store, body, newChartMeta(project, now, bytes));
}

/** A lost reply can leave an already committed copy. Never overwrite that chart on retry. */
async function copyOnce(store: ChartStore, project: StudioProject, now: number, id: string) {
  const existing = await store.get(id);
  const { body, bytes } = serializeProjectWithSize(project);
  if (
    existing &&
    existing.meta.deletedAt === undefined &&
    serializeProject(parseProject(existing.body)) === body
  )
    return existing.meta;
  return putNewChart(store, body, { ...newChartMeta(project, now, bytes), id });
}

/**
 * Creates a chart from a project, with its thumbnail, and announces it to other tabs.
 * @throws ImportRefusedError or TypeError when the project cannot be serialized within the size limit.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot save the chart.
 * @throws ProjectError when the destination is invalid before the save.
 * @throws ChartFilingError when the saved chart could not be filed.
 */
export async function createChart(
  store: ChartStore,
  project: StudioProject,
  now: number,
  location: StoreLocation,
  projectId?: string,
  transferId?: string,
): Promise<ChartMeta> {
  if (projectId !== undefined) await assertDestination(store, projectId);
  const created = transferId
    ? await copyOnce(store, project, now, transferId)
    : await insertChart(store, project, now);
  announceChartWrite(created.id, created.revision, location);
  return projectId === undefined ? created : fileNewChart(store, location, created, projectId);
}

/**
 * Checks that new or moved charts can be filed in `projectId`: no project, Examples, or an
 * active project that still exists.
 * @throws ProjectError when the destination is malformed, missing or archived.
 * @throws StoreUnavailableError when the projects cannot be read.
 */
export async function assertDestination(store: ChartStore, projectId: unknown): Promise<void> {
  if (projectId === null || projectId === EXAMPLES_ID) return;
  if (typeof projectId !== 'string') throw new ProjectError('Choose a project for the charts.');
  const project = (await store.projects.list()).find(({ id }) => id === projectId);
  if (!project) throw new ProjectError('This project no longer exists.');
  if (project.archived)
    throw new ProjectError('Unarchive this project before moving charts into it.');
}

/** A successful save followed by a failed filing. The caller can still open the saved chart. */
export class ChartFilingError extends ProjectError {
  readonly chartId: string;
  constructor(meta: ChartMeta, cause: unknown) {
    super(
      `“${meta.title || 'Untitled chart'}” was saved. Check its project in All charts before making another copy.`,
      { cause },
    );
    this.chartId = meta.id;
  }
}

async function fileNewChart(
  store: ChartStore,
  location: StoreLocation,
  created: ChartMeta,
  projectId: string,
): Promise<ChartMeta> {
  try {
    await fileChart(store, created.id, projectId);
  } catch (cause) {
    throw new ChartFilingError(created, cause);
  }
  announceProjectsChanged(location);
  return { ...created, projectId };
}

async function activeProjectOf(store: ChartStore, meta: ChartMeta): Promise<string | undefined> {
  if (meta.projectId === undefined || meta.projectId === EXAMPLES_ID) return undefined;
  const projects = await store.projects.list();
  return projects.some(({ id, archived }) => id === meta.projectId && !archived)
    ? meta.projectId
    : undefined;
}

/** Charts the author just added to one store, shown in the library until dismissed or replaced. */
export interface RecentLibraryAddition {
  kind: 'duplicated' | 'imported';
  ids: readonly string[];
}

const recentAdditions = new WeakMap<ChartStore, RecentLibraryAddition>();
const recentAdditionChanges = new EventTarget();
const RECENT_ADDITION_CHANGED = 'recent-addition-changed';

function setRecentAddition(store: ChartStore, addition: RecentLibraryAddition | null) {
  if (addition) recentAdditions.set(store, addition);
  else recentAdditions.delete(store);
  recentAdditionChanges.dispatchEvent(new Event(RECENT_ADDITION_CHANGED));
}

// Display names belong to this open library. The public title, backups and exports stay identical.
const copies = new WeakMap<ChartStore, Map<string, { title: string; name: string }>>();

/** A copy's working name until its author changes the public title. */
export function workingName(store: ChartStore, id: string, title: string): string {
  const copy = copies.get(store)?.get(id);
  return copy?.title === title ? copy.name : title;
}

/** Marks `id` as the chart just duplicated in `store`, replacing any earlier marker. */
export async function reportLibraryDuplication(
  store: ChartStore,
  { id, title }: ChartMeta,
): Promise<void> {
  const taken = new Set<string>();
  try {
    for (const chart of await store.list()) {
      taken.add(workingName(store, chart.id, chart.title));
    }
  } catch (cause) {
    // The copy is already saved. A failed library refresh must not invite a second write.
    console.error('Could not check existing copy names.', cause);
  }
  const labels = copies.get(store) ?? new Map();
  let name = `${title} copy`;
  for (let number = 2; taken.has(name); number++) name = `${title} copy ${number}`;
  labels.set(id, { title, name });
  copies.set(store, labels);
  setRecentAddition(store, { kind: 'duplicated', ids: [id] });
}

/** Marks `ids` as the charts one import just created in `store`; an empty import clears the marker. */
export function reportLibraryImport(store: ChartStore, ids: readonly string[]): void {
  setRecentAddition(store, ids.length ? { kind: 'imported', ids: [...ids] } : null);
}

/** The charts just added to `store` in this page, or null when there are none to point out. */
export function readRecentLibraryAddition(store: ChartStore): RecentLibraryAddition | null {
  return recentAdditions.get(store) ?? null;
}

/** Forgets the charts just added to `store`. */
export function dismissRecentLibraryAddition(store: ChartStore): void {
  setRecentAddition(store, null);
}

/** Calls `listener` whenever any store's recent addition changes; returns the unsubscribe. */
export function subscribeRecentLibraryAddition(listener: () => void): () => void {
  recentAdditionChanges.addEventListener(RECENT_ADDITION_CHANGED, listener);
  return () => recentAdditionChanges.removeEventListener(RECENT_ADDITION_CHANGED, listener);
}

/**
 * Reads the title text the author wrote for a readable chart, which is empty for a chart left
 * untitled even though the library lists it under a fallback name.
 * @throws ChartNotFoundError when the chart is gone or deleted.
 * @throws NewerProjectError, ProjectUpgradeError, SyntaxError, TypeError or Error
 * when the project cannot be read.
 * @throws StoreUnavailableError when the store cannot be read.
 */
export async function readChartTitle(store: ChartStore, id: string): Promise<string> {
  const title = readProject(await readLiveChart(store, id)).spec.chrome?.title;
  return (typeof title === 'string' ? title : title?.text) ?? '';
}

/**
 * Copies a readable chart under a new id, keeping its title exactly, and marks the copy as just
 * duplicated for the library. A copy of a chart in an active project joins that project; a copy
 * of an example or of a chart in an archived project is in no project.
 * @throws ChartNotFoundError when the original is gone or deleted.
 * @throws NewerProjectError, ProjectUpgradeError, SyntaxError, TypeError or Error
 * when the original cannot be read or the copy cannot be serialized.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot complete the copy.
 * @throws ProjectError when the project is removed between the copy and its filing; the copy
 * stays saved in no project.
 */
export async function duplicateChart(
  store: ChartStore,
  id: string,
  now: number,
  location: StoreLocation,
): Promise<ChartMeta> {
  const record = await readLiveChart(store, id);
  const copy = readProject(record);
  const { body, bytes } = serializeProjectWithSize(copy);
  const meta = withThumbnail(recordFor(copy, null, now, bytes), record.meta.thumbnail ?? null);
  const projectId = await activeProjectOf(store, record.meta);
  const created = await putNewChart(store, body, meta);
  announceChartWrite(created.id, created.revision, location);
  await reportLibraryDuplication(store, created);
  return projectId === undefined ? created : fileNewChart(store, location, created, projectId);
}

/**
 * Changes a readable chart's title.
 * @throws Error when another tab holds the edit lock for this chart.
 * @throws ChartNotFoundError when the chart is gone or deleted.
 * @throws NewerProjectError, ProjectUpgradeError, SyntaxError, TypeError or Error
 * when the project cannot be read, renamed or serialized.
 * @throws StaleWriteError when the chart changes before the rename is saved.
 * @throws StoreFullError or StoreUnavailableError if the store cannot complete the rename.
 */
export async function renameChart(
  store: ChartStore,
  id: string,
  title: string,
  now: number,
  location: StoreLocation,
): Promise<ChartMeta> {
  await assertUnlockedElsewhere(id);
  const record = await readLiveChart(store, id);
  const project = withTitle(readProject(record), title, now);
  const { body, bytes } = serializeProjectWithSize(project);
  const meta = { ...record.meta, ...recordFor(project, record.meta, now, bytes) };
  const saved = await store.put({ meta, body }, { expectedRevision: record.meta.revision });
  announceChartWrite(id, saved.revision, location);
  return saved;
}

/**
 * Hides a chart from the library until it is restored or purged.
 * @throws Error when another tab holds the edit lock for this chart.
 * @throws ChartNotFoundError when the chart is gone.
 * @throws StoreUnavailableError or StoreFullError when the store cannot save the deletion.
 */
export async function deleteChart(
  store: ChartStore,
  id: string,
  now: number,
  location: StoreLocation,
): Promise<void> {
  await assertUnlockedElsewhere(id);
  await store.delete(id, now);
  announceChartWrite(id, null, location);
}

/**
 * Returns a deleted chart to the library.
 * @throws ChartNotFoundError when the chart is gone.
 * @throws StoreUnavailableError or StoreFullError when the store cannot save the restoration.
 */
export async function restoreChart(
  store: ChartStore,
  id: string,
  location: StoreLocation,
): Promise<void> {
  await store.restore(id);
  announceChartWrite(id, null, location);
}

/**
 * Changes one assignment. Batch callers announce the complete set of successful moves together.
 * @throws ProjectError or ChartNotFoundError if the chart or destination no longer exists.
 */
export function fileChart(
  store: ChartStore,
  id: string,
  projectId: string | null,
  undoFrom?: string | null,
) {
  return store.projects.move(id, projectId, undoFrom);
}

/**
 * Purges only the confirmed ids, including recent deletions up to the largest safe wire timestamp.
 * @throws ForbiddenError for a member who cannot purge, or a store error on failure.
 */
export function purgeSelection(store: ChartStore, ids: readonly string[]) {
  return store.purge(Number.MAX_SAFE_INTEGER, { only: ids });
}

/**
 * Creates a project with a unique name and tells other tabs.
 * @throws ProjectError for a blank, multi-line, too long or duplicate name or note.
 * @throws StoreFullError or StoreUnavailableError when the store cannot save it.
 */
export async function createProject(
  store: ChartStore,
  location: StoreLocation,
  input: { name: string; note?: string },
): Promise<LibraryProject> {
  const project = await store.projects.create(input);
  announceProjectsChanged(location);
  return project;
}

/**
 * Renames, re-notes, archives or unarchives a project and tells other tabs.
 * @throws ProjectError for invalid input, a duplicate name or a project that no longer exists.
 * @throws ForbiddenError when the member did not create the project and is not an admin.
 * @throws StoreFullError or StoreUnavailableError when the store cannot save it.
 */
export async function updateProject(
  store: ChartStore,
  location: StoreLocation,
  id: string,
  patch: ProjectPatch,
): Promise<LibraryProject> {
  const project = await store.projects.update(id, patch);
  announceProjectsChanged(location);
  return project;
}

/**
 * Removes a project, leaving its charts in no project, and returns the store's one-use receipt
 * for {@link restoreProject}.
 * @throws ProjectError when the project no longer exists.
 * @throws ForbiddenError when the member did not create the project and is not an admin.
 * @throws StoreFullError or StoreUnavailableError when the store cannot save the change.
 */
export async function removeProject(
  store: ChartStore,
  location: StoreLocation,
  id: string,
): Promise<string> {
  const receipt = await store.projects.remove(id);
  announceProjectsChanged(location);
  return receipt;
}

/**
 * Brings back a removed project with its original id, owner, note, creation time and archive
 * state. Its charts are refiled separately.
 * @throws ProjectError when the receipt was used or expired, or the name is now taken.
 * @throws ForbiddenError when the member did not create the project and is not an admin.
 * @throws StoreFullError or StoreUnavailableError when the store cannot save the change.
 */
export async function restoreProject(
  store: ChartStore,
  location: StoreLocation,
  receipt: string,
): Promise<LibraryProject> {
  const project = await store.projects.restore(receipt);
  announceProjectsChanged(location);
  return project;
}
