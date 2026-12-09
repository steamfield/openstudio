/**
 * The server's bundled map boundaries: loads a set through `@openstudio/geography` once, remembers
 * it for the operations the MCP tools run, and attaches a copy of a saved map when a picture or a
 * report needs its regions. The server never stores an attached project: every write goes out in
 * saved form, with the placeholder in place of bundled geometry. This is the only server module
 * that imports `@openstudio/geography`.
 */
import type {
  BundledGeographyId,
  GeographyLookup,
  LoadedGeography,
} from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';

/**
 * The sets this server has loaded so far, for `OperationContext.geography`. Undefined for a set
 * that has not loaded, which the operations that need it refuse; `ensureServerGeography` loads it
 * first.
 */
export const serverGeography: GeographyLookup = (_id: BundledGeographyId) => {
  throw new Error('not implemented: serverGeography');
};

/**
 * The set `id`, loaded once and then remembered for `serverGeography`; a call while it loads
 * shares that load, and a failed load is never remembered, so the next call tries again.
 * @throws {GeographyLoadError} When the set's atlas fails to load, with the failure as its cause.
 */
export function ensureServerGeography(_id: BundledGeographyId): Promise<LoadedGeography> {
  throw new Error('not implemented: ensureServerGeography');
}

/**
 * A copy of `project` with its bundled boundaries attached, for a picture or a report; the same
 * project when it names no bundled geography or is already attached. The caller never saves it.
 * @throws {GeographyLoadError} When the project's set fails to load.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares, from `attachGeography`.
 */
export function attachedCopy(_project: StudioProject): Promise<StudioProject> {
  throw new Error('not implemented: attachedCopy');
}
