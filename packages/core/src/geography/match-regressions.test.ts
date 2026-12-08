import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { prepareSpec } from '../prepare-spec';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import type { GeographyMatch } from './types';

/** A hand-written topology whose features carry the enriched properties the matcher reads. */
const statesGeo: GeoMapSpec['geo'] = {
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

const sourceRows: DataRow[] = [
  { State: 'California', Rate: 9, Note: 'keep' },
  { State: 'Texsa', Rate: 5, Note: 'keep' },
  { State: 'Texas', Rate: 3, Note: 'drop' },
];

const keepNoted: RecipeStep = {
  id: 'keep-noted',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Note', op: 'equals', value: 'keep' }],
};

/** A map matched on `State`, prepared with `recipe`. `Region id` is prepared, so no `sourceKey`. */
function preparedMap(match: GeographyMatch, recipe: RecipeStep[]): StudioProject {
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
      geography: { source: { kind: 'bundled', id: 'us-states' }, match },
    },
    recipe,
  );
}

it('keeps each row on its own key when a filter is added to rows that were already keyed', () => {
  const before = preparedMap({ columns: ['State'] }, []);
  expect(before.spec.data.map((row) => row['Region id'])).toEqual(['06', null, '48']);
  const dropsCalifornia: RecipeStep = {
    id: 'drops-california',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'State', op: 'notEquals', value: 'California' }],
  };
  expect(prepareProject(before, [dropsCalifornia]).spec.data).toEqual([
    { State: 'Texsa', Rate: 5, Note: 'keep', 'Region id': null },
    { State: 'Texas', Rate: 3, Note: 'drop', 'Region id': '48' },
  ]);
});

it('matches the last good rows again from the current settings while a step is broken', () => {
  const before = preparedMap({ columns: ['State'] }, [keepNoted]);
  expect(before.spec.data).toEqual([
    { State: 'California', Rate: 9, Note: 'keep', 'Region id': '06' },
    { State: 'Texsa', Rate: 5, Note: 'keep', 'Region id': null },
  ]);
  // The Note column leaves the source, which breaks the filter, and then Texsa is assigned.
  const broken: StudioProject = {
    ...before,
    source: sourceRows.map(({ Note: _note, ...row }) => row),
    geography: {
      source: { kind: 'bundled', id: 'us-states' },
      match: { columns: ['State'], assign: { Texsa: '48' } },
    },
  };
  expect(prepareSpec(broken, [keepNoted]).data).toEqual([
    { State: 'California', Rate: 9, 'Region id': '06' },
    { State: 'Texsa', Rate: 5, 'Region id': '48' },
  ]);
});
