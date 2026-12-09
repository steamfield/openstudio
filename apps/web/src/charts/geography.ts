/**
 * The editor's bundled map boundaries: loads a set once through `@openstudio/geography` (behind a
 * dynamic import, so the loader and its tables stay out of the entry chunk), remembers it for
 * operations, tells the open editor when a set loads, and attaches it to a saved map wherever a
 * project enters the editor. A map whose set will not load stays unattached, which is a valid
 * state the author can keep editing; a failed load is never remembered as loaded, so the next
 * request (Try again, or the press that needed it) loads it again.
 */
import { GeographyLoadError, geographyLoadMessage } from '@openstudio/core/errors';
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography, sameSavedForm } from '@openstudio/core/geography/reference';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import { UNEXPECTED_FAILURE_MESSAGE } from '@openstudio/core/operations/apply';
import { geographyNeededBy } from '@openstudio/core/operations/geography-needs';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';

/** Why a set the open map waits for is not drawn: the connection, or a failure that is a bug. */
type BoundaryFailure = 'connection' | 'unexpected';

const loadedSets = new Map<BundledGeographyId, LoadedGeography>();
const loadingSets = new Map<BundledGeographyId, Promise<LoadedGeography>>();
const failedSets = new Map<BundledGeographyId, BoundaryFailure>();
/** Sets that loaded but would not attach to the open map, until the next attach succeeds. */
const unattachableSets = new Set<BundledGeographyId>();
const loadedListeners = new Set<(loaded: LoadedGeography) => void>();
const retryListeners = new Set<() => void>();
const noticeListeners = new Set<() => void>();

function noticeChanged(): void {
  for (const listener of noticeListeners) listener();
}

/**
 * The set `id` when it has already loaded, or undefined while it has not. This is the
 * `GeographyLookup` that `OPERATION_CONTEXT` hands to operations.
 */
export function loadedGeography(id: BundledGeographyId): LoadedGeography | undefined {
  return loadedSets.get(id);
}

/**
 * Loads `id` through the geography package, imported on first use.
 * @throws {GeographyLoadError} When the loader's own chunk or the set's atlas fails to load.
 */
async function loadSet(id: BundledGeographyId): Promise<LoadedGeography> {
  let load: typeof import('@openstudio/geography/load');
  try {
    load = await import('@openstudio/geography/load');
  } catch (cause) {
    throw new GeographyLoadError(BUNDLED_GEOGRAPHY_NAMES[id], { cause });
  }
  return load.loadGeography(id);
}

/**
 * The set `id`, loaded once and then remembered for `loadedGeography`; a call while it loads
 * shares that load. The first time it loads, every `onGeographyLoaded` listener hears of it
 * before this resolves. A failure is remembered only to say why on the canvas.
 * @throws {GeographyLoadError} When the set's module fails to load, with the failure as its cause;
 * nothing is remembered as loaded, so the next call tries again.
 * @throws {TypeError} When `id` is not a bundled geography id, as `loadGeography` refuses it.
 */
export function ensureGeography(id: BundledGeographyId): Promise<LoadedGeography> {
  const ready = loadedSets.get(id);
  if (ready) return Promise.resolve(ready);
  const pending = loadingSets.get(id);
  if (pending) return pending;
  const loading = loadSet(id).then(
    (loaded) => {
      loadingSets.delete(id);
      failedSets.delete(id);
      if (!loadedSets.has(id)) {
        loadedSets.set(id, loaded);
        for (const listener of loadedListeners) listener(loaded);
      }
      noticeChanged();
      return loaded;
    },
    (error: unknown) => {
      loadingSets.delete(id);
      failedSets.set(id, error instanceof GeographyLoadError ? 'connection' : 'unexpected');
      noticeChanged();
      throw error;
    },
  );
  loadingSets.set(id, loading);
  return loading;
}

/** Logs a failed load once: a connection failure as a warning, anything else as an error. */
function logLoadFailure(error: unknown, doing: string): void {
  if (error instanceof GeographyLoadError) console.warn(`${doing} failed.`, error);
  else console.error(`${doing} failed unexpectedly.`, error);
}

/**
 * Starts loading `id` without waiting, unless it has loaded, is loading or last failed: a set
 * that failed loads again only from Try again or a press that needs it. A failure is logged here.
 */
export function loadInBackground(id: BundledGeographyId): void {
  if (loadedSets.has(id) || loadingSets.has(id) || failedSets.has(id)) return;
  ensureGeography(id).catch((error: unknown) =>
    logLoadFailure(error, `Loading the ${BUNDLED_GEOGRAPHY_NAMES[id]} boundaries`),
  );
}

/**
 * `project` with its bundled boundaries attached, or the same project when it needs none or its
 * set fails to load. A connection failure is logged as a warning and an unexpected one as an
 * error, once, with its cause; either way the chart opens unattached and the canvas says which.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares, from `attachGeography`.
 */
export async function attachOpened(project: StudioProject): Promise<StudioProject> {
  const id = needsGeography(project);
  if (!id) return project;
  let loaded: LoadedGeography;
  try {
    loaded = await ensureGeography(id);
  } catch (error) {
    logLoadFailure(error, `Loading the ${BUNDLED_GEOGRAPHY_NAMES[id]} boundaries to open the map`);
    return project;
  }
  const attached = attachGeography(project, loaded);
  recordAttach(id, true);
  return attached;
}

/**
 * `project` with its boundaries attached when the set it waits for has already loaded, else
 * `project` itself. Never loads anything.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares, from `attachGeography`.
 */
export function attachIfLoaded(project: StudioProject): StudioProject {
  const id = needsGeography(project);
  const loaded = id === undefined ? undefined : loadedSets.get(id);
  return loaded ? attachGeography(project, loaded) : project;
}

/**
 * Records whether the set `id` attached to the open map, so the canvas says the right thing: a
 * loaded set that would not attach is a failure that is a bug, not the connection.
 */
export function recordAttach(id: BundledGeographyId, attached: boolean): void {
  const had = unattachableSets.has(id);
  if (attached) unattachableSets.delete(id);
  else unattachableSets.add(id);
  if (had !== !attached) noticeChanged();
}

/**
 * The sentence the canvas shows in place of a map waiting for `id`: the connection sentence while
 * the set has not loaded, and the editor's fixed sentence for a failure that is a bug (the
 * loader failed some other way, or the set loaded but would not attach).
 */
export function boundaryNotice(id: BundledGeographyId): string {
  if (unattachableSets.has(id) || failedSets.get(id) === 'unexpected')
    return UNEXPECTED_FAILURE_MESSAGE;
  return geographyLoadMessage(BUNDLED_GEOGRAPHY_NAMES[id]);
}

/** Calls `listener` whenever {@link boundaryNotice} may have changed, until the returned stop is called. */
export function onBoundaryNoticeChanged(listener: () => void): () => void {
  noticeListeners.add(listener);
  return () => {
    noticeListeners.delete(listener);
  };
}

/**
 * Whether work started on `started` still applies to `open`, the chart open now (its `chartId`
 * null when the author is off a chart route): the same chart, holding the same document apart
 * from attached boundaries. A load that finishes after the author opened another chart, closed
 * it, or edited it, is dropped.
 */
export function loadStillApplies(
  started: { chartId: string | null; project: StudioProject },
  open: { chartId: string | null; project: StudioProject },
): boolean {
  if (started.chartId === null || started.chartId !== open.chartId) return false;
  return sameSavedForm(started.project, open.project);
}

/**
 * The set `call` on `project` cannot run without and that has not loaded, or undefined. Core's
 * `geographyNeededBy` says which calls need a set; every other call runs on an unattached map.
 */
export function unloadedSetFor(
  project: StudioProject,
  call: OperationCall,
): BundledGeographyId | undefined {
  const needed = geographyNeededBy(project, call);
  return needed === undefined || loadedSets.has(needed) ? undefined : needed;
}

/** Calls `listener` with each set the first time it loads, until the returned stop is called. */
export function onGeographyLoaded(listener: (loaded: LoadedGeography) => void): () => void {
  loadedListeners.add(listener);
  return () => {
    loadedListeners.delete(listener);
  };
}

/**
 * Asks the open chart to load its boundaries again: the canvas's Try again. The canvas sees only
 * the spec it draws, so the editor that holds the project answers the request.
 */
export function requestBoundaryRetry(): void {
  for (const listener of retryListeners) listener();
}

/** Calls `listener` on each Try again until the returned stop is called. */
export function onBoundaryRetry(listener: () => void): () => void {
  retryListeners.add(listener);
  return () => {
    retryListeners.delete(listener);
  };
}
