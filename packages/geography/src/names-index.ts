/**
 * A bundled set's names without its boundaries, for the data check that asks whether a column
 * matches another set better than the chosen one. Loads only a set's name table, never an atlas
 * file.
 */
import type { BundledGeographyId, FeatureIndex } from '@openstudio/core/geography/types';

/**
 * An index over set `id`'s names, codes and aliases whose lookups equal those of `featureIndex`
 * over the loaded set.
 * @throws {TypeError} When `id` is not a bundled geography id.
 */
export async function loadNamesIndex(_id: BundledGeographyId): Promise<FeatureIndex> {
  throw new Error('not implemented: loadNamesIndex');
}
