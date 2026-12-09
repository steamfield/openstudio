/**
 * The site's seam to the editor's bundled boundaries. A demo that draws a map loads its set here,
 * hands the loaded set to the operations that build or change the map (`withGeography` on its
 * `demoContext`), and draws the project through `@openstudio/mount` as any other demo does.
 *
 * `@openstudio/geography` is only ever imported dynamically, and only from this file
 * (site-boundary.test.ts), so neither its loader nor a boundary file is in any page's first
 * requests: they load when an island asks for a set, as the editor loads them.
 */
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import type { OperationContext } from '@openstudio/core/operations/types';

export type { BundledGeographyId, LoadedGeography };

/**
 * The bundled set `id` (US states, US counties, world or Europe countries), enriched with its
 * region names and codes, ready to draw. The same promise for every later call once it loads; a
 * failed load is forgotten, so calling again retries.
 * @throws {GeographyLoadError} When the set's file fails to load, such as offline or after a
 * deploy replaced its chunk; its message names the set and says to try again.
 */
export async function loadBoundaries(id: BundledGeographyId): Promise<LoadedGeography> {
  const { loadGeography } = await import('@openstudio/geography/load');
  return loadGeography(id);
}

/**
 * `context` with `loaded` as the geographies its operations can read, for `chartType.choose` on
 * a map type and the `map.*` operations, which refuse a set the context has not loaded.
 */
export function withGeography(
  context: OperationContext,
  ...loaded: LoadedGeography[]
): OperationContext {
  return {
    ...context,
    geography: (id) => loaded.find((set) => set.id === id) ?? context.geography?.(id),
  };
}
