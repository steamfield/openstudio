/**
 * The editor's bundled map boundaries: loads a set once through `@openstudio/geography`, remembers
 * it for operations, and attaches it to a saved map wherever a project enters the editor. A map
 * whose set will not load stays unattached, which is a valid state the author can keep editing;
 * the sets that failed are kept so the canvas's Try again can load them again.
 */
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography } from '@openstudio/core/geography/reference';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';

const loadedSets = new Map<BundledGeographyId, LoadedGeography>();
const failedSets = new Set<BundledGeographyId>();
const retryListeners = new Set<() => void>();

/**
 * The set `id` when it has already loaded, or undefined while it has not. This is the
 * `GeographyLookup` that `OPERATION_CONTEXT` hands to operations.
 */
export function loadedGeography(id: BundledGeographyId): LoadedGeography | undefined {
  return loadedSets.get(id);
}

/**
 * The set `id`, loaded once and then remembered for `loadedGeography`.
 * @throws {TypeError} When `id` is not a bundled geography id, as `loadGeography` refuses it.
 * @throws {Error} When the set's module fails to load; the set is then listed as failed and the
 * next call tries again.
 */
export async function ensureGeography(id: BundledGeographyId): Promise<LoadedGeography> {
  const ready = loadedSets.get(id);
  if (ready) return ready;
  try {
    const loaded = await loadGeography(id);
    loadedSets.set(id, loaded);
    failedSets.delete(id);
    return loaded;
  } catch (error) {
    failedSets.add(id);
    throw error;
  }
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
 * Whether a load of `id` started for `requested` still applies to `open`, the chart that is open
 * now (its `chartId` null when the author is off a chart route): the same chart, still waiting for
 * that set. A load that finishes after the author opened another chart, or after the open chart
 * stopped naming the set, is dropped.
 */
export function loadStillApplies(
  requested: { chartId: string; id: BundledGeographyId },
  open: { chartId: string | null; project: StudioProject },
): boolean {
  return requested.chartId === open.chartId && needsGeography(open.project) === requested.id;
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
 * Starts loading each set in `ids` that has neither loaded nor failed, so an operation refused
 * with "Load the map's boundaries first." succeeds when it is asked again. A set that failed waits
 * for Try again instead of being fetched on every edit.
 */
export function startLoading(ids: readonly BundledGeographyId[]): void {
  for (const id of ids) {
    if (loadedSets.has(id) || failedSets.has(id)) continue;
    ensureGeography(id).catch((error: unknown) => {
      console.warn(`Could not load the ${id} boundaries.`, error);
    });
  }
}

/**
 * Asks the open chart to load its boundaries again and attach them: the canvas's Try again. The
 * canvas sees only the spec it draws, so the editor that holds the project answers the request.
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
