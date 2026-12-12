/**
 * Small hand-built geographies and the choropleth projects over them that the map operation and
 * color scale tests start from. Core tests may not import `@openstudio/geography`, so these
 * topologies are written by hand with the properties `enrich` puts on a bundled set's features
 * (`name`, `codes`, `aliases`, and for counties `parent` and `parentTerms`). Each feature is a
 * small square at a real longitude and latitude, so the engine projects and draws it.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { attachGeography } from '../../src/geography/attach';
import {
  type BundledGeographyId,
  type GeographyLookup,
  type GeographyMatch,
  type LoadedGeography,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from '../../src/geography/types';
import { newProject, type StudioProject } from '../../src/project';

/** A loaded set that names its bundled id, as every set the catalog loads does. */
export type BundledSet = LoadedGeography & { id: BundledGeographyId };

export interface FixtureFeature {
  id: string;
  name: string;
  codes: string[];
  aliases?: string[];
  parent?: string;
  parentTerms?: string[];
  /** Longitude and latitude of the square's south-west corner. */
  at: [longitude: number, latitude: number];
}

/** A closed one-degree square ring with its south-west corner at `at`, wound as GeoJSON expects. */
function squareArc([west, south]: [number, number], size: number): [number, number][] {
  return [
    [west, south],
    [west + size, south],
    [west + size, south + size],
    [west, south + size],
    [west, south],
  ];
}

/** The topology of one square per feature, `size` degrees wide, under `objectKey`. */
export function topologyOf(objectKey: string, features: FixtureFeature[], size: number) {
  return {
    type: 'Topology',
    objects: {
      [objectKey]: {
        type: 'GeometryCollection',
        geometries: features.map(({ id, name, codes, aliases = [], parent, parentTerms }, arc) => ({
          type: 'Polygon',
          id,
          properties: {
            name,
            codes,
            aliases,
            ...(parent === undefined ? {} : { parent }),
            ...(parentTerms === undefined ? {} : { parentTerms }),
          },
          arcs: [[arc]],
        })),
      },
    },
    arcs: features.map(({ at }) => squareArc(at, size)),
  };
}

const STATE_FEATURES: FixtureFeature[] = [
  { id: '01', name: 'Alabama', codes: ['01', 'AL'], aliases: ['Ala.'], at: [-87.3, 32.3] },
  { id: '06', name: 'California', codes: ['06', 'CA'], aliases: ['Calif.'], at: [-120, 36.7] },
  {
    id: '11',
    name: 'District of Columbia',
    codes: ['11', 'DC'],
    aliases: ['D.C.'],
    at: [-77.1, 38.8],
  },
  { id: '13', name: 'Georgia', codes: ['13', 'GA'], aliases: ['Ga.'], at: [-83.9, 32.2] },
  { id: '39', name: 'Ohio', codes: ['39', 'OH'], aliases: [], at: [-83.5, 39.8] },
  { id: '48', name: 'Texas', codes: ['48', 'TX'], aliases: ['Tex.'], at: [-99.8, 30.8] },
];

const COUNTRY_FEATURES: FixtureFeature[] = [
  { id: '076', name: 'Brazil', codes: ['BR', 'BRA', '076'], at: [-52.5, -10.5] },
  { id: '124', name: 'Canada', codes: ['CA', 'CAN', '124'], at: [-100, 55] },
  { id: '250', name: 'France', codes: ['FR', 'FRA', '250'], at: [2, 46] },
  { id: '276', name: 'Germany', codes: ['DE', 'DEU', '276'], at: [10, 50.5] },
  { id: '380', name: 'Italy', codes: ['IT', 'ITA', '380'], at: [12, 42] },
  { id: '392', name: 'Japan', codes: ['JP', 'JPN', '392'], at: [137.5, 35.5] },
];

const COUNTY_FEATURES: FixtureFeature[] = [
  {
    id: '13303',
    name: 'Washington County',
    codes: ['13303'],
    parent: '13',
    parentTerms: ['Georgia', '13', 'GA', 'Ga.'],
    at: [-83.3, 32.5],
  },
  {
    id: '41051',
    name: 'Multnomah County',
    codes: ['41051'],
    parent: '41',
    parentTerms: ['Oregon', '41', 'OR', 'Ore.'],
    at: [-122.9, 45.3],
  },
  {
    id: '41067',
    name: 'Washington County',
    codes: ['41067'],
    parent: '41',
    parentTerms: ['Oregon', '41', 'OR', 'Ore.'],
    at: [-123.5, 45.2],
  },
];

/** Six states (Alabama, California, DC, Georgia, Ohio, Texas) as `us-states` loads them, one key part. */
export const US_STATES: BundledSet = {
  id: 'us-states',
  name: 'US states',
  geo: {
    features: topologyOf('states', STATE_FEATURES, 1),
    objectKey: 'states',
    idField: 'id',
    projection: 'albersUsa',
  },
  keyParts: 1,
};

/** Six countries as `world-countries` loads them, one key part; Canada's code CA is also California's. */
export const WORLD_COUNTRIES: BundledSet = {
  id: 'world-countries',
  name: 'World countries',
  geo: {
    features: topologyOf('countries', COUNTRY_FEATURES, 4),
    objectKey: 'countries',
    idField: 'id',
    projection: 'equalEarth',
  },
  keyParts: 1,
};

/** Three counties, two of them named Washington County, as `us-counties` loads them: two key parts. */
export const US_COUNTIES: BundledSet = {
  id: 'us-counties',
  name: 'US counties',
  geo: {
    features: topologyOf('counties', COUNTY_FEATURES, 0.4),
    objectKey: 'counties',
    idField: 'id',
    projection: 'albersUsa',
  },
  keyParts: 2,
};

/** What the editor hands operations once the sets have loaded. */
export const LOADED_SETS: GeographyLookup = (id) =>
  [US_STATES, WORLD_COUNTRIES, US_COUNTIES].find((set) => set.id === id);

/** The state table an author pastes: one row per place, with a place that matches no state. */
export const STATE_ROWS: DataRow[] = [
  { State: 'Alabama', Rate: 2.9 },
  { State: 'California', Rate: 5.4 },
  { State: 'Georgia', Rate: 3.5 },
  { State: 'Texas', Rate: 4.2 },
  { State: 'Washington DC', Rate: 5.5 },
  { State: 'Puerto Rico', Rate: 6.1 },
];

/**
 * A choropleth over `rows` with the boundaries attached, as `chartType.choose` leaves it: the
 * source rows are only what the author pasted, `Region id` is a prepared column, and the map is
 * colored by `Rate` with `geography.match` naming the place columns.
 */
export function choroplethProject(
  options: {
    set?: BundledSet;
    rows?: DataRow[];
    match?: GeographyMatch;
    measure?: string;
    scale?: NonNullable<GeoMapSpec['encoding']['color']>['scale'];
  } = {},
): StudioProject {
  const {
    set = US_STATES,
    rows = STATE_ROWS,
    match = { columns: ['State'] },
    measure = 'Rate',
  } = options;
  const spec: GeoMapSpec = {
    type: 'map',
    data: rows,
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: {
        field: measure,
        type: 'quantitative',
        ...(options.scale ? { scale: options.scale } : {}),
      },
    },
  };
  const project: StudioProject = {
    ...newProject(spec),
    sourceKey: undefined,
    geography: { source: { kind: 'bundled', id: set.id }, match },
  };
  return attachGeography(project, set);
}
