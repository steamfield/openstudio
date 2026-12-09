/**
 * The server's bundled map boundaries: loads a set once per server, remembers it for the
 * operations the MCP tools run, and attaches a copy of a saved map when a picture or a report needs
 * its regions. The server never stores an attached project: every write goes out in saved form,
 * with the placeholder in place of bundled geometry. This is the only server module that imports
 * `@openstudio/geography`.
 */
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography, withoutBundledGeometry } from '@openstudio/core/geography/reference';
import type {
  BundledGeographyId,
  GeographyLookup,
  LoadedGeography,
} from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';

/**
 * Loads one bundled set. The real one is `loadGeography`; it rejects with `GeographyLoadError`
 * when the set's atlas fails to load.
 */
export type GeographyLoader = (id: BundledGeographyId) => Promise<LoadedGeography>;

/** One server's boundary sets: what has loaded, how to load more, and attached copies. */
export interface ServerGeography {
  /**
   * The sets this server has loaded so far, for `OperationContext.geography`. Undefined for a set
   * that has not loaded, which the operations that need it refuse; `ensure` loads it first.
   */
  lookup: GeographyLookup;
  /**
   * The set `id`, loaded once and then remembered for `lookup`; a call while it loads shares that
   * load, and a failed load is never remembered, so the next call tries again.
   * @throws {GeographyLoadError} When the set's atlas fails to load, with the failure as its cause.
   */
  ensure(id: BundledGeographyId): Promise<LoadedGeography>;
  /**
   * A copy of `project` with the bundled set it names attached in place of whatever geometry it
   * carries, for a picture, a report or a call that reads regions; the same project when it names
   * no bundled set. The caller never saves it attached.
   * @throws {GeographyLoadError} When the project's set fails to load.
   * @throws {ProjectFormatError} When the project's recipe no longer prepares, from `attachGeography`.
   */
  attachedCopy(project: StudioProject): Promise<StudioProject>;
}

/**
 * A server's own boundary sets, loaded through `load` and held by this instance alone, so two
 * servers in one process share nothing but what `load` itself caches.
 */
export function createServerGeography(load: GeographyLoader = loadGeography): ServerGeography {
  const loaded = new Map<BundledGeographyId, LoadedGeography>();
  const loading = new Map<BundledGeographyId, Promise<LoadedGeography>>();

  const ensure = (id: BundledGeographyId): Promise<LoadedGeography> => {
    const done = loaded.get(id);
    if (done) return Promise.resolve(done);
    const pending = loading.get(id);
    if (pending) return pending;
    const started = load(id)
      .then((set) => {
        loaded.set(id, set);
        return set;
      })
      .finally(() => loading.delete(id));
    loading.set(id, started);
    return started;
  };

  return {
    lookup: (id) => loaded.get(id),
    ensure,
    async attachedCopy(project) {
      // From the saved form, so a file carrying other geometry under a bundled id is drawn and
      // matched on the set it names, never on what it carried.
      const saved = withoutBundledGeometry(project);
      const id = needsGeography(saved);
      if (id === undefined) return project;
      return attachGeography(saved, await ensure(id));
    },
  };
}
