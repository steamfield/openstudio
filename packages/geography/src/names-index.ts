/**
 * A bundled set's names without its boundaries, for the data check that asks whether a column
 * matches another set better than the chosen one. Loads only a set's name table, never an atlas
 * file.
 */
import { featureIndex } from '@openstudio/core/geography/feature-index';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type FeatureIndex,
  type RegionProperties,
} from '@openstudio/core/geography/types';
import { countyRegion } from './counties';
import { US_STATES_ATLAS_ORDER, WORLD_ATLAS_ORDER } from './names/atlas-order';
import { EUROPE_COUNTRY_IDS } from './names/europe';
import { US_STATE_NAMES } from './names/us';
import { WORLD_NAMES } from './names/world';

/** A set's features as the names index sees them: id and names row, in the loaded set's order. */
type NamedFeatures = (readonly [id: string, row: RegionProperties | undefined])[];

/** Each set's named features, in the order the loaded set draws them. */
const NAMED_FEATURES: Record<BundledGeographyId, () => Promise<NamedFeatures>> = {
  'world-countries': async () => WORLD_ATLAS_ORDER.map((id) => [id, WORLD_NAMES[id]]),
  'us-states': async () => US_STATES_ATLAS_ORDER.map((id) => [id, US_STATE_NAMES[id]]),
  'europe-countries': async () =>
    WORLD_ATLAS_ORDER.filter((id) => EUROPE_COUNTRY_IDS.has(id)).map((id) => [id, WORLD_NAMES[id]]),
  'us-counties': async () => {
    const { US_COUNTY_ROWS } = await import('./names/us-counties');
    return US_COUNTY_ROWS.map(([fips, name]) => [fips, countyRegion(fips, name, US_STATE_NAMES)]);
  },
};

/** Each set's index, built on the first call for its id. A failed build leaves the map. */
const indexes = new Map<BundledGeographyId, Promise<FeatureIndex>>();

/**
 * An index over set `id`'s names, codes and aliases whose lookups equal those of `featureIndex`
 * over the loaded set; the same promise for every call once started. A build that fails (the
 * counties table's chunk did not load) is forgotten, so the next call tries again.
 * @throws {TypeError} When `id` is not a bundled geography id.
 */
export async function loadNamesIndex(id: BundledGeographyId): Promise<FeatureIndex> {
  if (!BUNDLED_GEOGRAPHY_IDS.includes(id)) {
    const known = BUNDLED_GEOGRAPHY_IDS.join(', ');
    throw new TypeError(`"${String(id)}" is not a bundled geography. Use one of: ${known}.`);
  }
  const started = indexes.get(id);
  if (started) return started;
  const building = NAMED_FEATURES[id]().then(indexOver);
  indexes.set(id, building);
  // Only the map's copy of the promise is handled here; the caller still sees the rejection.
  building.catch(() => indexes.delete(id));
  return building;
}

/** `featureIndex` over features with no geometry, carrying each names row as its properties. */
function indexOver(named: NamedFeatures): FeatureIndex {
  const features = named.map(([id, row]) => ({
    type: 'Feature',
    id,
    properties: row ?? {},
    geometry: null,
  }));
  return featureIndex({ features: { type: 'FeatureCollection', features } });
}
