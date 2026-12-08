/**
 * The editor's bundled map boundaries: loads a set once through `@openstudio/geography`, remembers
 * it for operations, and attaches it to a saved map wherever a project enters the editor. A map
 * whose set will not load stays unattached, which is a valid state the author can keep editing.
 */
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';

/**
 * The set `id` when it has already loaded, or undefined while it has not. This is the
 * `GeographyLookup` that `OPERATION_CONTEXT` hands to operations.
 */
export function loadedGeography(_id: BundledGeographyId): LoadedGeography | undefined {
  throw new Error('not implemented: loadedGeography');
}

/**
 * The set `id`, loaded once and then remembered for `loadedGeography`.
 * @throws {ProjectFormatError} "That geography is not available yet." for a set this version
 * does not load, as `loadGeography` refuses it.
 * @throws {Error} When the set's module fails to load; the next call tries again.
 */
export function ensureGeography(_id: BundledGeographyId): Promise<LoadedGeography> {
  throw new Error('not implemented: ensureGeography');
}

/**
 * `project` with its bundled boundaries attached, or the same project when it needs none or its
 * set fails to load (the failure is left for the canvas to show). Never rejects for a load failure.
 */
export function attachOpened(_project: StudioProject): Promise<StudioProject> {
  throw new Error('not implemented: attachOpened');
}
