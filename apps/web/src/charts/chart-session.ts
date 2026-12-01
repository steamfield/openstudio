/** Opens stored charts and serializes the writes from one editor. */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { recordFor, withThumbnail } from '@openstudio/library/chart-record';
import {
  StaleWriteError,
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import { type ReadChartResult, readChart } from '@openstudio/library/read-chart';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { requestPersistence } from '../store/persistence';
import { announceLibraryChange } from './library-events';
import { storeWords } from './store-words';

/** The outcome of trying to open one chart from the library. */
export type OpenedChart = ReadChartResult | { status: 'missing'; id: string };

/**
 * Reads and migrates one chart without writing back to the library.
 * @throws {StoreUnavailableError} When the store cannot read the chart.
 */
export async function openChart(store: ChartStore, id: string): Promise<OpenedChart> {
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined) return { status: 'missing', id };
  return readChart(record);
}

/** The outcome of saving a chart at its last known revision. */
export type SaveResult =
  | { status: 'saved'; meta: ChartMeta }
  | { status: 'conflict'; current: ChartMeta }
  | { status: 'full' | 'failed' | 'stopped'; message: string };

/** The one revision-aware writer for an open chart. */
export interface ChartSession {
  readonly id: string;
  readonly location: StoreLocation;
  /** Saves when the revision still matches, coalescing overlapping edits. */
  save(project: StudioProject): Promise<SaveResult>;
  /** Saves against the latest live revision instead of the last one this editor saw. */
  overwrite(project: StudioProject): Promise<SaveResult>;
}

/** The save notice's sentence: a refusal's or store failure's own message, else a fixed one. */
function saveFailureMessage(error: unknown, location: StoreLocation): string {
  return error instanceof ProjectFormatError ||
    error instanceof ImportRefusedError ||
    error instanceof StoreUnavailableError
    ? error.message
    : storeWords(location).saveFailed;
}

function saveFailure(error: unknown, location: StoreLocation): SaveResult {
  if (error instanceof StaleWriteError) {
    if (!error.current || error.current.deletedAt !== undefined)
      return { status: 'failed', message: storeWords(location).deleted };
    return { status: 'conflict', current: error.current };
  }
  if (error instanceof StoreFullError)
    return { status: 'full', message: storeWords(location).full };
  if (error instanceof StoreStoppedError && location.kind === 'folder')
    return { status: 'stopped', message: error.message };
  console.error('Could not save the chart.', error);
  return { status: 'failed', message: saveFailureMessage(error, location) };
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
  location: StoreLocation,
): Promise<{ meta: ChartMeta } | { failure: string }> {
  if (!overwrite) {
    const meta = await store.getMeta(id);
    if (!meta || meta.deletedAt !== undefined) return { failure: storeWords(location).deleted };
    if (meta.status === 'ok') return { meta };
  }
  const record = await store.get(id);
  if (!record || record.meta.deletedAt !== undefined)
    return { failure: storeWords(location).deleted };
  const readable = readChart(record);
  return readable.status === 'ready' ||
    (overwrite && location.kind === 'folder' && readable.status === 'damaged')
    ? { meta: record.meta }
    : { failure: readable.reason };
}

interface PendingSave {
  project: StudioProject;
  overwrite: boolean;
  completion: PromiseWithResolvers<SaveResult>;
}

const persistenceRequested = new WeakSet<ChartStore>();

function requestChartPersistence(store: ChartStore, location: StoreLocation): void {
  if (location.kind !== 'browser' || persistenceRequested.has(store)) return;
  persistenceRequested.add(store);
  void requestPersistence();
}

/**
 * Opens a writer for a readable chart. Each save that reaches the store carries a thumbnail
 * from `deps.thumbnail`, or `thumbnailFor` when none is given, and is announced to other tabs.
 */
export function createChartSession(
  store: ChartStore,
  opened: Extract<OpenedChart, { status: 'ready' }>,
  deps: {
    now(): number;
    thumbnail?(spec: SupportedSpec): string | null;
    unavailableReason?: string | null;
  } = { now: Date.now },
  location: StoreLocation,
): ChartSession {
  const { id } = opened;
  const renderThumbnail = deps.thumbnail ?? thumbnailFor;
  let revision = opened.revision;
  let inFlight = false;
  let pending: PendingSave | undefined;

  async function write(project: StudioProject, overwrite: boolean): Promise<SaveResult> {
    let meta: ChartMeta;
    try {
      const live = await readLiveMeta(store, id, overwrite, location);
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
      return saveFailure(error, location);
    }
    revision = meta.revision;
    if (deps.unavailableReason == null) requestChartPersistence(store, location);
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
    location,
    save: (project) => queue(project, false),
    overwrite: (project) => queue(project, true),
  };
}
