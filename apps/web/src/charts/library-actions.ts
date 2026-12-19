/**
 * Persists new charts, applies library actions to stored records and remembers, per store, the
 * charts the author just duplicated or imported so the library can point them out.
 */

import { ProjectFormatError } from '@openstudio/core/errors';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { newChartMeta, recordFor, withThumbnail } from '@openstudio/library/chart-record';
import { ChartNotFoundError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import type { ChartMeta, ChartRecord, ChartStore } from '@openstudio/library/types';
import { isChartOwnedElsewhere } from './chart-lock';
import { announceChartWrite } from './library-events';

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

function putNewChart(store: ChartStore, project: StudioProject, meta: ChartMeta) {
  return store.put({ meta, body: serializeProject(project) }, { expectedRevision: null });
}

/**
 * Stores a project as a new chart with its thumbnail, without telling other tabs, for callers
 * that create many charts and announce once at the end.
 * @throws Error or TypeError when the project cannot be serialized within the size limit.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot save the chart.
 */
export function insertChart(
  store: ChartStore,
  project: StudioProject,
  now: number,
): Promise<ChartMeta> {
  return putNewChart(store, project, newChartMeta(project, now));
}

/**
 * Creates a chart from a project, with its thumbnail, and announces it to other tabs.
 * @throws Error or TypeError when the project cannot be serialized within the size limit.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot save the chart.
 */
export async function createChart(
  store: ChartStore,
  project: StudioProject,
  now: number,
  location: StoreLocation,
  _projectId?: string,
): Promise<ChartMeta> {
  const created = await insertChart(store, project, now);
  announceChartWrite(created.id, created.revision, location);
  return created;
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

/** Marks `id` as the chart just duplicated in `store`, replacing any earlier marker. */
export function reportLibraryDuplication(store: ChartStore, id: string): void {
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
 * duplicated for the library.
 * @throws ChartNotFoundError when the original is gone or deleted.
 * @throws NewerProjectError, ProjectUpgradeError, SyntaxError, TypeError or Error
 * when the original cannot be read or the copy cannot be serialized.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot complete the copy.
 */
export async function duplicateChart(
  store: ChartStore,
  id: string,
  now: number,
  location: StoreLocation,
): Promise<ChartMeta> {
  const record = await readLiveChart(store, id);
  const copy = readProject(record);
  const meta = withThumbnail(recordFor(copy, null, now), record.meta.thumbnail ?? null);
  const created = await putNewChart(store, copy, meta);
  announceChartWrite(created.id, created.revision, location);
  reportLibraryDuplication(store, created.id);
  return created;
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
  const meta = { ...record.meta, ...recordFor(project, record.meta, now) };
  const saved = await store.put(
    { meta, body: serializeProject(project) },
    { expectedRevision: record.meta.revision },
  );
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
