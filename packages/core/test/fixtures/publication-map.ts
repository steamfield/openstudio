/** A country layer with a separate, time-keyed point table. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';

const countriesTopology = {
  type: 'Topology',
  objects: {
    countries: {
      type: 'GeometryCollection',
      geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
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
} as const;

// Preserve the imported map geometry and channels without gallery defaults.
export const pointMap: GeoMapSpec = {
  type: 'map',
  geo: {
    features: structuredClone(countriesTopology),
    objectKey: 'countries',
    idField: 'id',
  },
  data: [{ id: 'A', rate: 2, private: 'private' }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
  chrome: { title: 'Places', subtitle: 'Point locations' },
  fields: {
    id: { type: 'text' },
    rate: { type: 'number' },
    secretId: { type: 'text', role: 'identity' },
  },
  points: {
    data: [
      {
        lon: 1,
        lat: 2,
        value: 3,
        group: 'A',
        label: 'Place',
        priority: 4,
        info: 'Tooltip',
        year: 2025,
        secretId: 'private-id',
        private: 'private',
      },
    ],
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    size: { field: 'value', type: 'quantitative' },
    color: { field: 'group', type: 'nominal' },
    text: { field: 'label', type: 'nominal' },
    textPriority: { field: 'priority', type: 'quantitative' },
    tooltip: [{ field: 'info', type: 'nominal' }],
    time: { field: 'year', type: 'ordinal' },
    key: { field: 'secretId', type: 'nominal' },
    opacity: 0.7,
  },
};
