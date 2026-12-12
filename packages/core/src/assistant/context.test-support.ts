/** Helpers and fixtures shared by the assistant context tests beside it. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { withRows } from '../../test/assistant-fixtures';
import { dataTable } from '../../test/generate/tables-custom';

export function expected(project: ReturnType<typeof withRows>) {
  const { data: _data, ...settings } = project.spec;
  return {
    settings,
    recipe: [],
    columns: [
      {
        name: 'Month',
        type: 'text',
        inSource: true,
        inChart: true,
        roles: ['labels'],
        values: ['January', 'February'],
        valueCount: 2,
      },
      {
        name: 'Visits',
        type: 'number',
        inSource: true,
        inChart: true,
        roles: ['values'],
        min: 420,
        max: 550,
      },
    ],
  };
}

export const SOURCE_HEADER =
  "Open chart\nRanges and values are over the source data, before the recipe's filters and summaries.";

export function mapTopology() {
  return {
    type: 'Topology',
    arcs: [],
    objects: {
      first: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [1, 2] }] },
      areas: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'Point', coordinates: [3, 4] },
          { type: 'Point', coordinates: [5, 6] },
        ],
      },
    },
  };
}

export function mapSpec() {
  // A real paste refuses empty data before this check runs.
  return {
    type: 'map',
    data: [],
    encoding: {},
    chrome: { title: 'Original' },
    geo: {
      features: mapTopology(),
      objectKey: 'areas',
      detailLayers: [
        {
          id: 'detail',
          minZoom: 2,
          features: {
            type: 'FeatureCollection',
            features: [
              { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [7, 8] } },
            ],
          },
        },
        { id: 'default-object', minZoom: 3, features: mapTopology() },
      ],
    },
    points: {
      data: dataTable([{ lon: 1, lat: 2, secret: 'Private', pointId: 'p1' }]).rows,
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
      key: { field: 'pointId', type: 'nominal' },
    },
  } satisfies GeoMapSpec;
}

export function visitColumns() {
  return [
    {
      name: 'Month',
      type: 'text',
      inSource: true,
      inChart: true,
      roles: ['labels'],
      values: ['January', 'February'],
      valueCount: 2,
    },
    {
      name: 'Visits',
      type: 'number',
      inSource: true,
      inChart: true,
      roles: ['values'],
      min: 420,
      max: 550,
    },
  ];
}
