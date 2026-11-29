/** Opens stored charts and serializes the writes from one editor. */

import { ImportRefusedError, ProjectFormatError } from '../core/errors';
import { parseProject, type StudioProject, serializeProject } from '../core/project';
import { NewerProjectError } from '../core/project-format/version';
import type { SupportedSpec } from '../core/spec-kind';
import { StaleWriteError, StoreFullError, StoreUnavailableError } from '../store/errors';
import { requestPersistence } from '../store/persistence';
import type { ChartMeta, ChartRecord, ChartStore } from '../store/types';
import { recordFor, withThumbnail } from './chart-record';
import { announceLibraryChange } from './library-events';
import { thumbnailFor } from './thumbnail';

const UNREADABLE_CHART = "This chart's file is damaged and cannot be opened here.";
const DELETED_CHART = 'This chart was deleted in another tab.';

/** The outcome of trying to open one chart from the library. */
export type OpenedChart =
  | { status: 'ready'; id: string; project: StudioProject; revision: number }
  | { status: 'damaged' | 'newer'; id: string; raw: string; reason: string }
  | { status: 'missing'; id: string };

/**
 * Reads and migrates one chart without writing back to the library.
 * @throws {StoreUnavailableError} When the store cannot read the chart.
 */
export async function openChart(store: ChartStore, id: string): Promise<OpenedChart> {
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined) return { status: 'missing', id };
  return readChart(record);
}

/** Why a chart cannot be read: a format refusal's own sentence, else the fixed one, logging a bug. */
function damagedReason(error: unknown): string {
  if (error instanceof ProjectFormatError || error instanceof ImportRefusedError)
    return error.message;
  if (!(error instanceof SyntaxError)) console.error('Could not read the chart.', error);
  return UNREADABLE_CHART;
}

function readChart(record: ChartRecord): Exclude<OpenedChart, { status: 'missing' }> {
  const { meta, body: raw } = record;
  const { id } = meta;
  try {
    const project = parseProject(raw);
    if (meta.status === 'ok') return { status: 'ready', id, project, revision: meta.revision };
    return { status: meta.status, id, raw, reason: meta.statusReason ?? UNREADABLE_CHART };
  } catch (error) {
    if (error instanceof NewerProjectError)
      return { status: 'newer', id, raw, reason: error.message };
    return { status: 'damaged', id, raw, reason: meta.statusReason ?? damagedReason(error) };
  }
}

/** The outcome of saving a chart at its last known revision. */
export type SaveResult =
  | { status: 'saved'; meta: ChartMeta }
  | { status: 'conflict'; current: ChartMeta }
  | { status: 'full' | 'failed'; message: string };

/** The one revision-aware writer for an open chart. */
export interface ChartSession {
  readonly id: string;
  /** Saves when the revision still matches, coalescing overlapping edits. */
  save(project: StudioProject): Promise<SaveResult>;
  /** Saves against the latest live revision instead of the last one this editor saw. */
  overwrite(project: StudioProject): Promise<SaveResult>;
}

/** The save notice's sentence: a refusal's or store failure's own message, else a fixed one. */
function saveFailureMessage(error: unknown): string {
  return error instanceof ProjectFormatError ||
    error instanceof ImportRefusedError ||
    error instanceof StoreUnavailableError
    ? error.message
    : 'This browser could not save the chart.';
}

function saveFailure(error: unknown): SaveResult {
  if (error instanceof StaleWriteError) {
    if (!error.current || error.current.deletedAt !== undefined)
      return { status: 'failed', message: DELETED_CHART };
    return { status: 'conflict', current: error.current };
  }
  if (error instanceof StoreFullError)
    return { status: 'full', message: 'This browser is out of space' };
  console.error('Could not save the chart.', error);
  return { status: 'failed', message: saveFailureMessage(error) };
}

/**
 * Reads what a save checks before it writes. A plain save reads only the metadata, since the
 * revision check and `put` guard the rest; the body is read only for "Keep this tab's version"
 * or when the stored status says the chart cannot be read.
 */
async function readLiveMeta(
  store: ChartStore,
  id: string,
  overwrite: boolean,
): Promise<{ meta: ChartMeta } | { failure: string }> {
  if (!overwrite) {
    const meta = await store.getMeta(id);
    if (!meta || meta.deletedAt !== undefined) return { failure: DELETED_CHART };
    if (meta.status === 'ok') return { meta };
  }
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined) return { failure: DELETED_CHART };
  const readable = readChart(record);
  return readable.status === 'ready' ? { meta: record.meta } : { failure: readable.reason };
}

interface PendingSave {
  project: StudioProject;
  overwrite: boolean;
  completion: PromiseWithResolvers<SaveResult>;
}

const persistenceRequested = new WeakSet<ChartStore>();

function requestChartPersistence(store: ChartStore): void {
  if (store.kind !== 'indexeddb' || persistenceRequested.has(store)) return;
  persistenceRequested.add(store);
  void requestPersistence().catch((error) => {
    console.warn('Could not request persistent storage.', error);
  });
}

/**
 * Opens a writer for a readable chart. Each save that reaches the store carries a thumbnail
 * from `deps.thumbnail`, or `thumbnailFor` when none is given, and is announced to other tabs.
 */
export function createChartSession(
  store: ChartStore,
  opened: Extract<OpenedChart, { status: 'ready' }>,
  deps: { now(): number; thumbnail?(spec: SupportedSpec): string | null } = { now: Date.now },
): ChartSession {
  const { id } = opened;
  const renderThumbnail = deps.thumbnail ?? thumbnailFor;
  let revision = opened.revision;
  let inFlight = false;
  let pending: PendingSave | undefined;

  async function write(project: StudioProject, overwrite: boolean): Promise<SaveResult> {
    let meta: ChartMeta;
    try {
      const live = await readLiveMeta(store, id, overwrite);
      if ('failure' in live) return { status: 'failed', message: live.failure };
      const current = live.meta;
      if (!overwrite && current.revision !== revision) return { status: 'conflict', current };

      const body = serializeProject(project);
      const nextMeta = withThumbnail(
        recordFor(project, current, deps.now()),
        renderThumbnail(project.spec),
      );
      meta = await store.put(
        { meta: nextMeta, body },
        { expectedRevision: overwrite ? current.revision : revision },
      );
    } catch (error) {
      return saveFailure(error);
    }
    revision = meta.revision;
    requestChartPersistence(store);
    announceLibraryChange(id);
    return { status: 'saved', meta };
  }

  async function drain() {
    inFlight = true;
    while (pending) {
      const { project, overwrite, completion } = pending;
      pending = undefined;
      completion.resolve(await write(project, overwrite));
    }
    inFlight = false;
  }

  function queue(project: StudioProject, overwrite: boolean): Promise<SaveResult> {
    const completion = pending?.completion ?? Promise.withResolvers<SaveResult>();
    // An explicit keep still applies when a newer edit replaces its queued snapshot.
    pending = { project, overwrite: overwrite || (pending?.overwrite ?? false), completion };
    if (!inFlight) void drain();
    return completion.promise;
  }

  return {
    id,
    save: (project) => queue(project, false),
    overwrite: (project) => queue(project, true),
  };
}
