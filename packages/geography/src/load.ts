/**
 * Loads a bundled boundary set on demand, enriched with names and codes, and keeps it per id. The
 * only module that imports atlas files, each behind its own `import()`.
 */
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';

/**
 * The bundled set `id`, ready to draw; the same object on every later call once it has loaded.
 * @throws {TypeError} When `id` is not a bundled geography id.
 * @throws {Error} "That geography is not available yet." for a set this version does not load.
 */
export function loadGeography(_id: BundledGeographyId): Promise<LoadedGeography> {
  throw new Error('not implemented');
}
