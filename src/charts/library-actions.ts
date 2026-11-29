/** Persists new charts and applies library actions to stored records. */

import { applyOperation } from '../core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '../core/project';
import { ChartNotFoundError } from '../store/errors';
import type { ChartMeta, ChartRecord, ChartStore } from '../store/types';
import { isChartOwnedElsewhere } from './chart-lock';
import { recordFor } from './chart-record';
import { announceLibraryChange } from './library-events';

const LOCKED_CHART_MESSAGE = 'This chart is open in another tab. Close it there first.';

async function assertUnlockedElsewhere(id: string): Promise<void> {
  if (await isChartOwnedElsewhere(id)) throw new Error(LOCKED_CHART_MESSAGE);
}

async function readLiveChart(store: ChartStore, id: string): Promise<ChartRecord> {
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined) throw new ChartNotFoundError(id);
  return record;
}

function readProject({ meta, body }: ChartRecord): StudioProject {
  if (meta.status === 'newer') {
    throw new Error(
      meta.statusReason ?? 'Saved by a newer OpenStudio. Update this install to open it.',
    );
  }
  if (meta.status === 'damaged') {
    throw new Error(meta.statusReason ?? "This chart's file is damaged and cannot be opened here.");
  }
  return parseProject(body);
}

function withTitle(project: StudioProject, title: string, now: number): StudioProject {
  const renamed = applyOperation(
    project,
    { name: 'document.rename', input: { title } },
    { now: () => now, newId: () => crypto.randomUUID() },
  );
  if (!renamed.ok) throw new Error(renamed.message, { cause: renamed.cause });
  return renamed.project;
}

/**
 * Creates a chart from a project.
 * @throws Error or TypeError when the project cannot be serialized within the size limit.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot save the chart.
 */
export async function createChart(
  store: ChartStore,
  project: StudioProject,
  now: number,
): Promise<ChartMeta> {
  const meta = recordFor(project, null, now);
  const created = await store.put(
    { meta, body: serializeProject(project) },
    { expectedRevision: null },
  );
  announceLibraryChange(created.id);
  return created;
}

/**
 * Copies a readable chart under a new id.
 * @throws ChartNotFoundError when the original is gone or deleted.
 * @throws NewerProjectError, ProjectUpgradeError, SyntaxError, TypeError or Error
 * when the original cannot be read or the copy cannot be renamed or serialized.
 * @throws StaleWriteError if the generated id already exists.
 * @throws StoreFullError or StoreUnavailableError if the store cannot complete the copy.
 */
export async function duplicateChart(
  store: ChartStore,
  id: string,
  now: number,
): Promise<ChartMeta> {
  const record = await readLiveChart(store, id);
  const copy = withTitle(readProject(record), `Copy of ${record.meta.title}`, now);
  return createChart(store, copy, now);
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
): Promise<ChartMeta> {
  await assertUnlockedElsewhere(id);
  const record = await readLiveChart(store, id);
  const project = withTitle(readProject(record), title, now);
  const meta = { ...record.meta, ...recordFor(project, record.meta, now) };
  const saved = await store.put(
    { meta, body: serializeProject(project) },
    { expectedRevision: record.meta.revision },
  );
  announceLibraryChange(id);
  return saved;
}

/**
 * Hides a chart from the library until it is restored or purged.
 * @throws Error when another tab holds the edit lock for this chart.
 * @throws ChartNotFoundError when the chart is gone.
 * @throws StoreUnavailableError or StoreFullError when the store cannot save the deletion.
 */
export async function deleteChart(store: ChartStore, id: string, now: number): Promise<void> {
  await assertUnlockedElsewhere(id);
  await store.delete(id, now);
  announceLibraryChange(id);
}

/**
 * Returns a deleted chart to the library.
 * @throws ChartNotFoundError when the chart is gone.
 * @throws StoreUnavailableError or StoreFullError when the store cannot save the restoration.
 */
export async function restoreChart(store: ChartStore, id: string): Promise<void> {
  await store.restore(id);
  announceLibraryChange(id);
}
