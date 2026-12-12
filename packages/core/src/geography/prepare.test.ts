import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { profileColumns } from '../chart-types/assign';
import { ProjectFormatError } from '../errors';
import { prepareSpec } from '../prepare-spec';
import { newProject, parseProject, prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import { type GeographyMatch, UNATTACHED_TOPOLOGY } from './types';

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
  { State: 'Georgia', Rate: 1 },
]).rows;

const keyedEncoding: GeoMapSpec['encoding'] = {
  key: { field: 'Region id', type: 'nominal' },
  color: { field: 'Rate', type: 'quantitative' },
};

const stateMatch: GeographyMatch = { columns: ['State'] };

/**
 * A map project whose rows are matched on `State`. `newProject` copies the encoding's key into
 * `sourceKey`, but `Region id` is prepared, not a source column, so the fixture clears it.
 */
function mapProject(
  options: {
    rows?: DataRow[];
    geo?: GeoMapSpec['geo'];
    match?: GeographyMatch;
    bundled?: boolean;
  } = {},
): StudioProject {
  const { rows = sourceRows, geo = statesGeo, match = stateMatch, bundled = true } = options;
  // Preserve the imported map geometry and channels without gallery defaults.
  const project = newProject({ type: 'map', geo, data: rows, encoding: keyedEncoding });
  return {
    ...project,
    sourceKey: undefined,
    geography: {
      source: bundled ? { kind: 'bundled', id: 'us-states' } : { kind: 'embedded' },
      match,
    },
  };
}

const withoutAlabama: RecipeStep = {
  id: 'without-alabama',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'State', op: 'notEquals', value: 'Alabama' }],
};

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('prepareSpec on a map with a match', () => {
  it('writes the matched feature id on every row, null where nothing matched', () => {
    const rows = [...sourceRows, { State: 'Atlantis', Rate: 7 }];
    expect(prepareSpec(mapProject({ rows }), []).data).toEqual([
      { State: 'Alabama', Rate: 2, 'Region id': '01' },
      { State: 'California', Rate: 9, 'Region id': '06' },
      { State: 'Texas', Rate: 5, 'Region id': '48' },
      { State: 'Georgia', Rate: 1, 'Region id': '13' },
      { State: 'Atlantis', Rate: 7, 'Region id': null },
    ]);
  });

  it('keeps each remaining row on its own key after a recipe filter drops a row ahead of it', () => {
    expect(prepareProject(mapProject(), [withoutAlabama]).spec.data).toEqual([
      { State: 'California', Rate: 9, 'Region id': '06' },
      { State: 'Texas', Rate: 5, 'Region id': '48' },
      { State: 'Georgia', Rate: 1, 'Region id': '13' },
    ]);
  });

  it('clears the key when a source cell changes from Texas to Texsa', () => {
    const before = prepareProject(mapProject(), []);
    expect(before.spec.data.map((row) => row['Region id'])).toEqual(['01', '06', '48', '13']);
    const edited = {
      ...before,
      source: sourceRows.map((row) => (row.State === 'Texas' ? { ...row, State: 'Texsa' } : row)),
    };
    expect(prepareProject(edited, []).spec.data).toEqual([
      { State: 'Alabama', Rate: 2, 'Region id': '01' },
      { State: 'California', Rate: 9, 'Region id': '06' },
      { State: 'Texsa', Rate: 5, 'Region id': null },
      { State: 'Georgia', Rate: 1, 'Region id': '13' },
    ]);
  });

  it('uses the per-place assignment the project stores', () => {
    const project = mapProject({
      rows: dataTable([{ State: 'Texsa', Rate: 5 }]).rows,
      match: { columns: ['State'], assign: { Texsa: '48' } },
    });
    expect(prepareSpec(project, []).data).toEqual([{ State: 'Texsa', Rate: 5, 'Region id': '48' }]);
  });

  it('keys the rows of a saved map when it is read back', () => {
    const saved = parseProject(JSON.stringify(mapProject()));
    expect(saved.spec.data).toEqual([
      { State: 'Alabama', Rate: 2, 'Region id': '01' },
      { State: 'California', Rate: 9, 'Region id': '06' },
      { State: 'Texas', Rate: 5, 'Region id': '48' },
      { State: 'Georgia', Rate: 1, 'Region id': '13' },
    ]);
  });
});

describe('prepareSpec without usable boundaries', () => {
  it('writes null keys and does not throw on an unattached project', () => {
    const project = mapProject({ geo: { ...statesGeo, features: UNATTACHED_TOPOLOGY } });
    expect(prepareSpec(project, []).data).toEqual([
      { State: 'Alabama', Rate: 2, 'Region id': null },
      { State: 'California', Rate: 9, 'Region id': null },
      { State: 'Texas', Rate: 5, 'Region id': null },
      { State: 'Georgia', Rate: 1, 'Region id': null },
    ]);
  });

  it('returns the rows unchanged for a map with no geography', () => {
    // Preserve the imported map geometry and channels without gallery defaults.
    const project = newProject({
      type: 'map',
      geo: statesGeo,
      data: sourceRows,
      encoding: { color: keyedEncoding.color },
    });
    expect(project.geography).toBeUndefined();
    expect(prepareSpec(project, []).data).toEqual(sourceRows);
  });
});

describe('a source column named Region id', () => {
  const rows = dataTable([{ State: 'Texas', Rate: 5, 'Region id': 'mine' }]).rows;

  it('is refused on a map with a match', () => {
    const error = thrown(() => prepareSpec(mapProject({ rows }), []));
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect((error as ProjectFormatError).message).toBe(
      '“Region id” is the name the map gives its matched regions. Use another column name.',
    );
  });

  it('is left alone on a map with no match', () => {
    const project = { ...mapProject({ rows }), geography: undefined };
    expect(prepareSpec(project, []).data).toEqual(rows);
  });
});

it('does not list Region id among the columns of a keyed map', () => {
  const spec = prepareSpec(mapProject(), []);
  expect(profileColumns(spec)).toEqual({
    columns: [
      { field: 'State', type: 'text' },
      { field: 'Rate', type: 'number' },
    ],
    numbers: 1,
    texts: 1,
    dates: 0,
  });
});
