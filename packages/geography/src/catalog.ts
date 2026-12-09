/** The bundled boundary sets the picker lists, with where each comes from. Data only; no geometry. */
import { BUNDLED_GEOGRAPHY_NAMES, type BundledGeographyId } from '@openstudio/core/geography/types';

/** One bundled boundary set as the picker and the docs describe it. */
export interface GeographyEntry {
  id: BundledGeographyId;
  /** The name the picker shows. */
  name: string;
  /** Where the boundaries come from, as the picker and the docs credit it. */
  source: string;
  license: string;
  /** How many place columns a row needs to name one region: 2 for a county and its state. */
  keyParts: 1 | 2;
}

const NATURAL_EARTH = 'Natural Earth 1:50m, via world-atlas';
const US_CENSUS = 'US Census Bureau cartographic boundaries, via us-atlas';

/** Every bundled set, one per `BundledGeographyId`, in the order the picker lists them. */
export const GEOGRAPHIES: readonly GeographyEntry[] = [
  {
    id: 'world-countries',
    name: BUNDLED_GEOGRAPHY_NAMES['world-countries'],
    source: NATURAL_EARTH,
    license: 'Public domain',
    keyParts: 1,
  },
  {
    id: 'us-states',
    name: BUNDLED_GEOGRAPHY_NAMES['us-states'],
    source: US_CENSUS,
    license: 'Public domain',
    keyParts: 1,
  },
  {
    id: 'us-counties',
    name: BUNDLED_GEOGRAPHY_NAMES['us-counties'],
    source: US_CENSUS,
    license: 'Public domain',
    keyParts: 2,
  },
  {
    id: 'europe-countries',
    name: BUNDLED_GEOGRAPHY_NAMES['europe-countries'],
    source: NATURAL_EARTH,
    license: 'Public domain',
    keyParts: 1,
  },
];
