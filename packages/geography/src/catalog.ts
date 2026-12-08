/** The bundled boundary sets the picker lists, with where each comes from. Data only; no geometry. */
import type { BundledGeographyId } from '@openstudio/core/geography/types';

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
  /** Whether `loadGeography` can load it in this version. */
  available: boolean;
}

const NATURAL_EARTH = 'Natural Earth 1:50m, via world-atlas';
const US_CENSUS = 'US Census Bureau cartographic boundaries, via us-atlas';

/** Every bundled set, one per `BundledGeographyId`, in the order the picker lists them. */
export const GEOGRAPHIES: readonly GeographyEntry[] = [
  {
    id: 'world-countries',
    name: 'World countries',
    source: NATURAL_EARTH,
    license: 'Public domain',
    keyParts: 1,
    available: true,
  },
  {
    id: 'us-states',
    name: 'US states',
    source: US_CENSUS,
    license: 'Public domain',
    keyParts: 1,
    available: true,
  },
  {
    id: 'us-counties',
    name: 'US counties',
    source: US_CENSUS,
    license: 'Public domain',
    keyParts: 2,
    available: false,
  },
  {
    id: 'europe-countries',
    name: 'Europe countries',
    source: NATURAL_EARTH,
    license: 'Public domain',
    keyParts: 1,
    available: false,
  },
];
