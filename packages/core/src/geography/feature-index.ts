/** Builds the lookup the matcher reads from a map's boundaries. Pure. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { FeatureIndex } from './types';

/**
 * The lookup by name, code, alias and parent over `geo.features`, the same object for the same
 * features object. Reads enriched `RegionProperties`, and falls back to the feature id and
 * `properties[geo.idField]` for boundaries that were never enriched.
 */
export function featureIndex(_geo: GeoMapSpec['geo']): FeatureIndex {
  throw new Error('not implemented');
}
