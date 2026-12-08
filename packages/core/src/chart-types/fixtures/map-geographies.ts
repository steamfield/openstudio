/**
 * Small loaded geographies for core's map tests. Core may not import `@openstudio/geography`, so
 * these are hand-written topologies whose features carry the properties `enrich` writes
 * (`name`, `codes`, `aliases`), a few regions each instead of the atlas.
 */
import type { LoadedGeography } from '../../geography/types';

interface Region {
  id: string;
  name: string;
  codes: string[];
  aliases: string[];
}

/** A closed square ring for the `index`th region: 4 degrees wide, side by side. */
function squareRing(index: number): [number, number][] {
  const west = -125 + index * 6;
  return [
    [west, 30],
    [west + 4, 30],
    [west + 4, 34],
    [west, 34],
    [west, 30],
  ];
}

/** A topology with one polygon per region, each carrying the properties `enrich` writes. */
function enrichedTopology(objectKey: string, regions: Region[]) {
  return {
    type: 'Topology',
    arcs: regions.map((_, index) => squareRing(index)),
    objects: {
      [objectKey]: {
        type: 'GeometryCollection',
        geometries: regions.map(({ id, name, codes, aliases }, index) => ({
          type: 'Polygon',
          id,
          arcs: [[index]],
          properties: { name, codes, aliases },
        })),
      },
    },
  };
}

/** Five US states as `loadGeography('us-states')` returns them, keyed by two-digit FIPS. */
export const US_STATES: LoadedGeography = {
  id: 'us-states',
  name: 'US states',
  keyParts: 1,
  geo: {
    objectKey: 'states',
    projection: 'albersUsa',
    features: enrichedTopology('states', [
      { id: '01', name: 'Alabama', codes: ['01', 'AL'], aliases: ['Ala.'] },
      { id: '06', name: 'California', codes: ['06', 'CA'], aliases: ['Calif.'] },
      { id: '13', name: 'Georgia', codes: ['13', 'GA'], aliases: ['Ga.'] },
      { id: '39', name: 'Ohio', codes: ['39', 'OH'], aliases: [] },
      { id: '48', name: 'Texas', codes: ['48', 'TX'], aliases: ['Tex.'] },
    ]),
  },
};

/** Three countries as `loadGeography('world-countries')` returns them; Georgia is also a state. */
export const WORLD_COUNTRIES: LoadedGeography = {
  id: 'world-countries',
  name: 'World countries',
  keyParts: 1,
  geo: {
    objectKey: 'countries',
    projection: 'equalEarth',
    features: enrichedTopology('countries', [
      { id: '124', name: 'Canada', codes: ['124', 'CA', 'CAN'], aliases: [] },
      { id: '268', name: 'Georgia', codes: ['268', 'GE', 'GEO'], aliases: [] },
      { id: '276', name: 'Germany', codes: ['276', 'DE', 'DEU'], aliases: [] },
    ]),
  },
};
