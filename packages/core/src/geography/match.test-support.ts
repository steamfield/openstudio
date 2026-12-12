/** Helpers and fixtures shared by the place matching tests beside it. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { featureIndex } from './feature-index';
import type { RegionProperties } from './types';

export interface Place {
  id: string;
  name: string;
  codes?: string[];
  aliases?: string[];
  parent?: string;
}

/** A hand-written topology whose features carry the enriched properties the matcher reads. */
export function geoOf(places: Place[]): GeoMapSpec['geo'] {
  return {
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: places.map(({ id, name, codes = [], aliases = [], parent }) => ({
            type: 'Polygon',
            id,
            properties: { name, codes, aliases, ...(parent === undefined ? {} : { parent }) },
            arcs: [[0]],
          })),
        },
      },
      arcs: [
        [
          [0, 0],
          [1, 0],
          [0, 1],
          [0, 0],
        ],
      ],
    },
    objectKey: 'places',
    idField: 'id',
  };
}

export const states = () =>
  featureIndex(
    geoOf([
      { id: '06', name: 'California', codes: ['06', 'CA'] },
      { id: '48', name: 'Texas', codes: ['48', 'TX'] },
      { id: '13', name: 'Georgia', codes: ['13', 'GA'] },
      { id: '36', name: 'New York', codes: ['36', 'NY'] },
      { id: '01', name: 'Alabama', codes: ['01', 'AL'] },
    ]),
  );

// The two Congos share the alias "Congo"; the Democratic Republic comes first in topology order.
export const world = () =>
  featureIndex(
    geoOf([
      { id: '384', name: "Côte d'Ivoire", codes: ['384', 'CI', 'CIV'], aliases: ['Ivory Coast'] },
      {
        id: '840',
        name: 'United States',
        codes: ['840', 'US', 'USA'],
        aliases: ['USA', 'United States', 'US'],
      },
      { id: '180', name: 'Democratic Republic of the Congo', aliases: ['Congo'] },
      { id: '178', name: 'Republic of the Congo', aliases: ['Congo'] },
    ]),
  );

export const countyPlaces: Place[] = [
  { id: '41067', name: 'Washington County', parent: 'Oregon' },
  { id: '41039', name: 'Lane County', parent: 'Oregon' },
  { id: '49053', name: 'Washington County', parent: 'Utah' },
];

export const counties = () => featureIndex(geoOf(countyPlaces));

/** A hand-written topology whose features carry the enriched properties the matcher reads. */
export const statesGeo: GeoMapSpec['geo'] = {
  features: {
    type: 'Topology',
    objects: {
      states: {
        type: 'GeometryCollection',
        geometries: [
          { id: '06', name: 'California', codes: ['06', 'CA'] },
          { id: '48', name: 'Texas', codes: ['48', 'TX'] },
        ].map(({ id, name, codes }) => ({
          type: 'Polygon',
          id,
          properties: { name, codes, aliases: [] },
          arcs: [[0]],
        })),
      },
    },
    arcs: [
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ],
    ],
  },
  objectKey: 'states',
  idField: 'id',
};

/** Two counties named alike, each enriched with its state's id and the terms its state answers to. */
export const countyGeo = (counties: (RegionProperties & { id: string })[]): GeoMapSpec['geo'] => ({
  features: {
    type: 'Topology',
    objects: {
      counties: {
        type: 'GeometryCollection',
        geometries: counties.map(({ id, ...properties }) => ({
          type: 'Polygon',
          id,
          properties,
          arcs: [[0]],
        })),
      },
    },
    arcs: [
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ],
    ],
  },
  objectKey: 'counties',
  idField: 'id',
});

/** A JSON-imported cell with no usable string form: `String()` throws on it. */
export const objectCell = JSON.parse('{"toString": 1}') as DataRow[string];
