/**
 * The editor's bundled map boundaries: loads a set once through `@openstudio/geography`, remembers
 * it for operations, tells the open editor when a set loads, and attaches it to a saved map
 * wherever a project enters the editor. A map whose set will not load stays unattached, which is a
 * valid state the author can keep editing; a failed load is never remembered, so the next request
 * (Try again, or the press that needed it) loads it again.
 */
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography, withoutBundledGeometry } from '@openstudio/core/geography/reference';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import type { HistoryEntry, NamedHistory } from '@openstudio/core/history';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';

/** What the canvas and a press that needed the set say when a set will not load. */
export const BOUNDARIES_NOT_LOADED = "The map's boundaries could not be loaded.";

/** A bundled set's module would not load (offline, or a chunk gone after a deploy). */
export class BoundariesNotLoadedError extends Error {
  readonly id: BundledGeographyId;
  constructor(id: BundledGeographyId, options?: ErrorOptions) {
    super(BOUNDARIES_NOT_LOADED, options);
    this.name = 'BoundariesNotLoadedError';
    this.id = id;
  }
}

const loadedSets = new Map<BundledGeographyId, LoadedGeography>();
const loadedListeners = new Set<(loaded: LoadedGeography) => void>();
const retryListeners = new Set<() => void>();

/**
 * The set `id` when it has already loaded, or undefined while it has not. This is the
 * `GeographyLookup` that `OPERATION_CONTEXT` hands to operations.
 */
export function loadedGeography(id: BundledGeographyId): LoadedGeography | undefined {
  return loadedSets.get(id);
}

/**
 * The set `id`, loaded once and then remembered for `loadedGeography`. The first time it loads,
 * every `onGeographyLoaded` listener hears of it before this resolves.
 * @throws {TypeError} When `id` is not a bundled geography id, as `loadGeography` refuses it.
 * @throws {BoundariesNotLoadedError} When the set's module fails to load, with the failure as its
 * cause; nothing is remembered, so the next call tries again.
 */
export async function ensureGeography(id: BundledGeographyId): Promise<LoadedGeography> {
  const ready = loadedSets.get(id);
  if (ready) return ready;
  // An id outside the catalog is a caller's bug, refused by `loadGeography` as it is. Anything
  // else is the module failing to load, which browsers report as a TypeError too.
  if (!isBundledId(id)) return loadGeography(id);
  let loaded: LoadedGeography;
  try {
    loaded = await loadGeography(id);
  } catch (cause) {
    throw new BoundariesNotLoadedError(id, { cause });
  }
  if (!loadedSets.has(id)) {
    loadedSets.set(id, loaded);
    for (const listener of loadedListeners) listener(loaded);
  }
  return loaded;
}

/**
 * `project` with its bundled boundaries attached, or the same project when it needs none or its
 * set fails to load (the failure is logged and left for the canvas to show). Never rejects for a
 * load failure.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares, from `attachGeography`.
 */
export async function attachOpened(project: StudioProject): Promise<StudioProject> {
  const id = needsGeography(project);
  if (!id) return project;
  let loaded: LoadedGeography;
  try {
    loaded = await ensureGeography(id);
  } catch (error) {
    console.warn(`Could not load the ${id} boundaries; the map opens without them.`, error);
    return project;
  }
  return attachGeography(project, loaded);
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
 * `project` with `loaded` attached when it waits for that set, else `project`. A project whose
 * rows no longer prepare stays unattached, a valid state; the caller that dispatched the attach
 * reports it once for the present.
 */
function attachedTo(project: StudioProject, loaded: LoadedGeography): StudioProject {
  if (loaded.id === undefined || needsGeography(project) !== loaded.id) return project;
  try {
    return attachGeography(project, loaded);
  } catch {
    return project;
  }
}

function attachedEntry(entry: HistoryEntry, loaded: LoadedGeography): HistoryEntry {
  const project = attachedTo(entry.project, loaded);
  return project === entry.project ? entry : { ...entry, project };
}

/**
 * `history` with `loaded` attached to the present and to every past and future project waiting
 * for that set, keeping labels and the open edit group; `history` itself when none waits for it.
 * Pure: an undo or redo after it never lands on a project waiting for a set that has loaded.
 */
export function attachHistory(history: NamedHistory, loaded: LoadedGeography): NamedHistory {
  const present = attachedTo(history.present, loaded);
  const past = history.past.map((entry) => attachedEntry(entry, loaded));
  const future = history.future.map((entry) => attachedEntry(entry, loaded));
  const changed =
    present !== history.present ||
    past.some((entry, index) => entry !== history.past[index]) ||
    future.some((entry, index) => entry !== history.future[index]);
  return changed ? { ...history, past, present, future } : history;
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
  if (started.project === open.project) return true;
  return (
    JSON.stringify(withoutBundledGeometry(started.project)) ===
    JSON.stringify(withoutBundledGeometry(open.project))
  );
}

function isBundledId(value: unknown): value is BundledGeographyId {
  return BUNDLED_GEOGRAPHY_IDS.some((id) => id === value);
}

/**
 * The bundled sets `calls` name in their input: `chartType.choose`'s `geography` and
 * `map.setGeography`'s `id`. An id that is not a bundled set is left for the operation to refuse.
 */
export function geographiesNamedBy(calls: readonly OperationCall[]): BundledGeographyId[] {
  const named = calls.map((call) => {
    const input = call.input as Record<string, unknown> | undefined;
    if (call.name === 'chartType.choose') return input?.geography;
    if (call.name === 'map.setGeography') return input?.id;
    return undefined;
  });
  return [...new Set(named.filter(isBundledId))];
}

/**
 * The sets `calls` on `project` need that have not loaded: those the calls name, and the set the
 * project waits for.
 */
export function unloadedSetsFor(
  project: StudioProject,
  calls: readonly OperationCall[],
): BundledGeographyId[] {
  const waiting = needsGeography(project);
  const needed = [...geographiesNamedBy(calls), ...(waiting ? [waiting] : [])];
  return [...new Set(needed)].filter((id) => !loadedSets.has(id));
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
