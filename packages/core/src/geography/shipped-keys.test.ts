import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { filteredPublication } from '../../test/fixtures/phase-3-projects';
import { dataTable } from '../../test/generate/tables-custom';
import { embedDocument } from '../embed-document';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import { shippedData } from '../shipped-data';

const stateFeatures = [
  { id: '01', name: 'Alabama', codes: ['01', 'AL'] },
  { id: '06', name: 'California', codes: ['06', 'CA'] },
  { id: '48', name: 'Texas', codes: ['48', 'TX'] },
  { id: '13', name: 'Georgia', codes: ['13', 'GA'] },
];

/** A hand-written topology whose features carry the enriched properties the matcher reads. */
const statesGeo: GeoMapSpec['geo'] = {
  features: {
    type: 'Topology',
    objects: {
      states: {
        type: 'GeometryCollection',
        geometries: stateFeatures.map(({ id, name, codes }) => ({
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

const sourceRows: DataRow[] = dataTable([
  { State: 'Alabama', Rate: 2 },
  { State: 'California', Rate: 9 },
  { State: 'Texas', Rate: 5 },
  { State: 'Atlantis', Rate: 7 },
  { State: 'Georgia', Rate: 1 },
]).rows;

const withoutAlabama: RecipeStep = {
  id: 'without-alabama',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'State', op: 'notEquals', value: 'Alabama' }],
};

/**
 * A keyed map with Alabama filtered out of its prepared rows, so the keys only line up with the
 * shipped rows when they come from the prepared rows. `newProject` copies the encoding's key into
 * `sourceKey`, but `Region id` is prepared, not a source column, so the fixture clears it.
 */
function keyedMap(published?: StudioProject['published']): StudioProject {
  // Preserve the imported map geometry and channels without gallery defaults.
  const project = newProject({
    type: 'map',
    geo: statesGeo,
    data: sourceRows,
    encoding: {
      key: { field: 'Region id', type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
  });
  return prepareProject(
    {
      ...project,
      sourceKey: undefined,
      geography: { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
      published,
    },
    [withoutAlabama],
  );
}

describe('shippedData for a keyed map', () => {
  it('ships the place column, leaves Region id out of every column list and rows and returns the keys in row order', () => {
    expect(shippedData(keyedMap())).toEqual({
      columns: ['State', 'Rate'],
      offerableColumns: ['State', 'Rate'],
      rows: [
        { State: 'California', Rate: 9 },
        { State: 'Texas', Rate: 5 },
        { State: 'Atlantis', Rate: 7 },
        { State: 'Georgia', Rate: 1 },
      ],
      withheld: [],
      getTheData: null,
      regionKeys: ['06', '48', null, '13'],
    });
  });

  it('does not offer Region id to Get the data even when the policy names it', () => {
    const shipped = shippedData(keyedMap({ columns: 'chart', getTheData: ['State', 'Region id'] }));
    expect(shipped.getTheData).toEqual({
      columns: ['State'],
      rows: [
        { State: 'California' },
        { State: 'Texas' },
        { State: 'Atlantis' },
        { State: 'Georgia' },
      ],
    });
    expect(shipped.regionKeys).toEqual(['06', '48', null, '13']);
  });

  it('has no region keys for a chart, and everything else is unchanged', () => {
    const shipped = shippedData(filteredPublication());
    expect(shipped.regionKeys).toBeUndefined();
    expect(shipped).toEqual({
      columns: ['Year', 'Rate'],
      offerableColumns: ['Year', 'Rate', 'Region', 'Note'],
      rows: [
        { Year: '2023', Rate: 0.2 },
        { Year: '2025', Rate: 0.3 },
      ],
      withheld: ['Region', 'Note'],
      getTheData: null,
    });
  });
});

describe('embedDocument for a keyed map', () => {
  const input = { runtime: 'runtime-hash', width: 640 };
  const expectedRows = [
    { Rate: 9, 'Region id': '06' },
    { Rate: 5, 'Region id': '48' },
    { Rate: 7, 'Region id': null },
    { Rate: 1, 'Region id': '13' },
  ];

  it('writes Region id onto each shipped row and keeps the key encoding', () => {
    const spec = embedDocument(keyedMap({ columns: ['Rate'] }), input).spec;
    expect(spec.data).toEqual(expectedRows);
    if (!('type' in spec) || spec.type !== 'map') throw new Error('Expected a map.');
    expect(spec.encoding.key).toEqual({ field: 'Region id', type: 'nominal' });
    expect(spec.geo).toEqual(statesGeo);
  });

  it('ships the place and value columns and Region id under the default policy', () => {
    const spec = embedDocument(keyedMap(), input).spec;
    expect(spec.data).toEqual([
      { State: 'California', Rate: 9, 'Region id': '06' },
      { State: 'Texas', Rate: 5, 'Region id': '48' },
      { State: 'Atlantis', Rate: 7, 'Region id': null },
      { State: 'Georgia', Rate: 1, 'Region id': '13' },
    ]);
  });
});
