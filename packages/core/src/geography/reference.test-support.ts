/** Helpers and fixtures shared by the bundled-geography reference tests beside it. */
import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import {
  newProject,
  parseProject,
  prepareProject,
  type StudioProject,
  serializeProject,
} from '../project';
import { type GeographyRef, type LoadedGeography, REGION_KEY_FIELD } from './types';

/** A square at `west`, `south` with sides of one degree, as a closed ring. */
export function square(west: number, south: number): [number, number][] {
  return [
    [west, south],
    [west + 1, south],
    [west + 1, south + 1],
    [west, south + 1],
    [west, south],
  ];
}

/** Four small states as a TopoJSON topology, enriched the way `loadGeography` enriches them. */
export const STATES = [
  { id: '01', name: 'Alabama', codes: ['01', 'AL'], aliases: ['Bama'], rate: 2.9 },
  { id: '04', name: 'Arizona', codes: ['04', 'AZ'], aliases: [], rate: 3.6 },
  { id: '06', name: 'California', codes: ['06', 'CA'], aliases: ['Calif'], rate: 5.4 },
  { id: '48', name: 'Texas', codes: ['48', 'TX'], aliases: ['Lone Star State'], rate: 4.2 },
] as const;

export const TOPOLOGY = {
  type: 'Topology',
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: STATES.map(({ id, name, codes, aliases }, index) => ({
        type: 'Polygon',
        id,
        properties: { name, codes: [...codes], aliases: [...aliases] },
        arcs: [[index]],
      })),
    },
  },
  arcs: STATES.map((_state, index) => square(index * 2, 30)),
};

/** A finer layer drawn on zoom, which a saved project must not carry. */
export const DETAIL_TOPOLOGY = {
  type: 'Topology',
  objects: {
    counties: {
      type: 'GeometryCollection',
      geometries: [{ type: 'Polygon', id: '01001', arcs: [[0]] }],
    },
  },
  arcs: [square(0, 30)],
};

export const LOADED: LoadedGeography = {
  id: 'us-states',
  name: 'US states',
  keyParts: 1,
  geo: {
    features: TOPOLOGY,
    projection: 'mercator',
    idField: 'id',
    detailLayers: [{ id: 'counties', features: DETAIL_TOPOLOGY, minZoom: 4 }],
    zoom: true,
    focus: '01',
  },
};

export const STATE_MATCH = { columns: ['State'] };

export const BUNDLED: GeographyRef = {
  source: { kind: 'bundled', id: 'us-states' },
  match: STATE_MATCH,
};

/** The table the author brought: places and values, no region ids. */
export const SOURCE_ROWS = STATES.map(({ name, rate }) => ({ State: name, Rate: rate }));

/** The same rows with each state's id in `Region id`. */
export const KEYED_ROWS = STATES.map(({ id, name, rate }) => ({
  State: name,
  Rate: rate,
  [REGION_KEY_FIELD]: id,
}));

/** A choropleth keyed on `Region id` over `data`. */
export function mapSpec(geo: GeoMapSpec['geo'], data: GeoMapSpec['data']): GeoMapSpec {
  return {
    type: 'map',
    data,
    geo,
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rate by state' },
  };
}

/**
 * A map project with the boundaries attached; the reader's own zoom and focus differ from the
 * set's. With a geography, its places are matched on State and only the prepared rows carry
 * `Region id`, as the matcher writes it. With none, the map is joined on exact ids and its own
 * table holds a `Region id` column. `newProject` copies the key into `sourceKey`, which a matched
 * map's source does not have, so it is cleared.
 */
export function attachedProject(geography: GeographyRef | 'none' = BUNDLED): StudioProject {
  const geo = { ...LOADED.geo, zoom: { maxZoom: 6 }, focus: '06' };
  if (geography === 'none') return newProject(mapSpec(geo, KEYED_ROWS));
  const project = { ...newProject(mapSpec(geo, SOURCE_ROWS)), sourceKey: undefined, geography };
  return prepareProject(project, project.recipe);
}

/** The project as a reader gets it after opening a saved file: valid, with its boundaries missing. */
export function unattachedProject(): StudioProject {
  return parseProject(serializeProject(attachedProject()));
}

export const chartProject = newProject({
  mark: 'bar',
  data: [
    { Region: 'North', Base: 10 },
    { Region: 'East', Base: 20 },
  ],
  encoding: {
    x: { field: 'Region', type: 'nominal' },
    y: { field: 'Base', type: 'quantitative' },
  },
} satisfies ChartSpec);

export const tableProject = newProject({
  type: 'table',
  data: [{ State: 'Alabama', Rate: 2.9 }],
  columns: [{ key: 'State' }, { key: 'Rate' }],
} satisfies TableSpec);

/** Saved-form cases the other reference tests do not reach: maps naming no geography, and the extra refusals. */

/** Two one-degree squares as a TopoJSON topology, the shape `loadGeography` returns. */
export const TOPOLOGY_SAVED = {
  type: 'Topology',
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: '06', properties: { name: 'California' }, arcs: [[0]] },
        { type: 'Polygon', id: '48', properties: { name: 'Texas' }, arcs: [[1]] },
      ],
    },
  },
  arcs: [
    [
      [0, 30],
      [1, 30],
      [1, 31],
      [0, 30],
    ],
    [
      [2, 30],
      [3, 30],
      [3, 31],
      [2, 30],
    ],
  ],
};

export const LOADED_SAVED: LoadedGeography = {
  id: 'us-states',
  name: 'US states',
  keyParts: 1,
  geo: { features: TOPOLOGY_SAVED, projection: 'mercator', idField: 'id' },
};

/** A map project over `TOPOLOGY`, naming `geography` when one is given. */
export function mapProject(geography?: GeographyRef): StudioProject {
  const project = newProject({
    type: 'map',
    data: [
      { State: 'California', Rate: 5.4, 'Region id': '06' },
      { State: 'Texas', Rate: 4.2, 'Region id': '48' },
    ],
    geo: LOADED_SAVED.geo,
    encoding: {
      key: { field: 'Region id', type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
  } satisfies GeoMapSpec);
  return geography ? { ...project, geography } : project;
}
