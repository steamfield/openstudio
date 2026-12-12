/** Helpers and fixtures shared by the `mapDataChecks` tests beside it. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { featureIndex } from './feature-index';

export interface Place {
  id: string;
  name: string;
  codes?: string[];
  parent?: string;
  parentTerms?: string[];
}

/** A hand-written topology whose features carry the enriched properties the index reads. */
export function geoOf(places: Place[]): GeoMapSpec['geo'] {
  return {
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: places.map(({ id, name, codes = [], parent, parentTerms }) => ({
            type: 'Polygon',
            id,
            properties: {
              name,
              codes,
              aliases: [],
              ...(parent === undefined ? {} : { parent }),
              ...(parentTerms === undefined ? {} : { parentTerms }),
            },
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

export const statesIndex = featureIndex(
  geoOf([
    { id: '06', name: 'California', codes: ['06', 'CA'] },
    { id: '48', name: 'Texas', codes: ['48', 'TX'] },
    { id: '13', name: 'Georgia', codes: ['13', 'GA'] },
    { id: '36', name: 'New York', codes: ['36', 'NY'] },
    { id: '01', name: 'Alabama', codes: ['01', 'AL'] },
    { id: '39', name: 'Ohio', codes: ['39', 'OH'] },
    { id: '41', name: 'Oregon', codes: ['41', 'OR'] },
    { id: '49', name: 'Utah', codes: ['49', 'UT'] },
  ]),
);

export const oregon = { parent: '41', parentTerms: ['Oregon', 'OR', '41'] };

export const utah = { parent: '49', parentTerms: ['Utah', 'UT', '49'] };

export const countiesIndex = featureIndex(
  geoOf([
    { id: '41039', name: 'Lane County', codes: ['41039'], ...oregon },
    { id: '41003', name: 'Benton County', codes: ['41003'], ...oregon },
    { id: '41067', name: 'Washington County', codes: ['41067'], ...oregon },
    { id: '49035', name: 'Salt Lake County', codes: ['49035'], ...utah },
    { id: '49051', name: 'Wasatch County', codes: ['49051'], ...utah },
    { id: '49053', name: 'Washington County', codes: ['49053'], ...utah },
  ]),
);

export const usStates = { name: 'US states', index: statesIndex, keyParts: 1 } as const;

export const usCounties = { name: 'US counties', index: countiesIndex, keyParts: 2 } as const;

/** Rows of `State` and `Rate` for the named states, with rates 1, 2, 3 and so on. */
export const stateRows = (...states: string[]): DataRow[] =>
  states.map((State, position) => ({ State, Rate: position + 1 }));

export const stateFields = { State: 'text', Rate: 'number' } as const;

export const usStatesChecked = {
  name: 'US states',
  keyParts: 1,
  index: featureIndex(
    geoOf([
      { id: '06', name: 'California', codes: ['06', 'CA'] },
      { id: '48', name: 'Texas', codes: ['48', 'TX'] },
      { id: '39', name: 'Ohio', codes: ['39', 'OH'] },
      { id: '49', name: 'Utah', codes: ['49', 'UT'] },
    ]),
  ),
} as const;

export const usCountiesChecked = {
  name: 'US counties',
  keyParts: 2,
  index: featureIndex(
    geoOf([
      { id: '41039', name: 'Lane County', codes: ['41039'], ...oregon },
      { id: '41067', name: 'Washington County', codes: ['41067'], ...oregon },
      { id: '41005', name: 'Clackamas County', codes: ['41005'], ...oregon },
      { id: '49053', name: 'Washington County', codes: ['49053'], ...utah },
      { id: '49011', name: 'Davis County', codes: ['49011'], ...utah },
    ]),
  ),
} as const;
