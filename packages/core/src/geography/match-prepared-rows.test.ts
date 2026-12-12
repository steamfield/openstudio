/** Matching on prepared rows: two columns, match reports, region keys through filters and steps, and object cells. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { profileColumns } from '../chart-types/assign';
import { ProjectFormatError } from '../errors';
import { prepareSpec } from '../prepare-spec';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import { shippedData } from '../shipped-data';
import { featureIndex } from './feature-index';
import { matchRegions } from './match';
import { counties, countyPlaces, geoOf, objectCell, statesGeo, world } from './match.test-support';
import { type GeographyMatch, REGION_KEY_FIELD } from './types';

const sourceRows: DataRow[] = dataTable([
  { State: 'California', Rate: 9, Note: 'keep' },
  { State: 'Texsa', Rate: 5, Note: 'keep' },
  { State: 'Texas', Rate: 3, Note: 'drop' },
]).rows;

const keepNoted: RecipeStep = {
  id: 'keep-noted',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Note', op: 'equals', value: 'keep' }],
};

/**
 * A map matched on `State`, prepared with `recipe` and keyed on `key`. `newProject` copies the
 * key into `sourceKey`, which the fixture clears as the other map fixtures do.
 */
function preparedMap(
  match: GeographyMatch,
  recipe: RecipeStep[],
  key = REGION_KEY_FIELD,
): StudioProject {
  // Preserve the imported map geometry and channels without gallery defaults.
  const project = newProject({
    type: 'map',
    geo: statesGeo,
    data: sourceRows,
    encoding: {
      key: { field: key, type: 'nominal' },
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

describe('two columns', () => {
  const columns = ['County', 'State'];

  it('resolve a county through its state, so one name in two states is two features', () => {
    const { keys, report } = matchRegions(
      [
        { County: 'Washington County', State: 'Oregon' },
        { County: 'Washington County', State: 'Utah' },
        { County: 'Lane County', State: 'Oregon' },
      ],
      { columns },
      counties(),
    );
    expect(keys).toEqual(['41067', '49053', '41039']);
    expect(report.matched.map(({ featureId, rows }) => ({ featureId, rows }))).toEqual([
      { featureId: '41067', rows: 1 },
      { featureId: '49053', rows: 1 },
      { featureId: '41039', rows: 1 },
    ]);
    expect(report.unmatched).toEqual([]);
    expect(report.ambiguous).toEqual([]);
    expect(report.duplicates).toEqual([]);
  });

  it('leave a county with no state, or the wrong state, unmatched instead of guessing', () => {
    const { keys, report } = matchRegions(
      [
        { County: 'Washington County', State: '' },
        { County: 'Lane County', State: null },
        { County: 'Washington County', State: 'Texas' },
        { County: 'Washington County', State: 'Utah' },
      ],
      { columns },
      counties(),
    );
    expect(keys).toEqual([null, null, null, '49053']);
    expect(report.unmatched.map(({ rows }) => rows)).toEqual([1, 1, 1]);
    expect(report.ambiguous).toEqual([]);
  });

  it('match nothing on an index with no parent values and report every place unmatched', () => {
    const flat = featureIndex(geoOf(countyPlaces.map(({ parent, ...place }) => place)));
    const { keys, report } = matchRegions(
      [
        { County: 'Washington County', State: 'Oregon' },
        { County: 'Lane County', State: 'Oregon' },
      ],
      { columns },
      flat,
    );
    expect(keys).toEqual([null, null]);
    expect(report.matched).toEqual([]);
    expect(report.unmatched.map(({ rows }) => rows)).toEqual([1, 1]);
  });
});

it('lists matched, unmatched, ambiguous and duplicate places each in first-seen row order', () => {
  const { keys, report } = matchRegions(
    [
      { Country: 'Atlantis' },
      { Country: 'Congo' },
      { Country: 'USA' },
      { Country: 'Ivory Coast' },
      { Country: 'Narnia' },
      { Country: 'Congo' },
      { Country: 'United States' },
      { Country: 'Ivory Coast' },
      { Country: 'Atlantis' },
    ],
    { columns: ['Country'] },
    world(),
  );
  expect(keys).toEqual([null, null, '840', '384', null, null, '840', '384', null]);
  expect(report).toEqual({
    regions: 4,
    matched: [
      { place: 'USA', featureId: '840', rows: 1 },
      { place: 'Ivory Coast', featureId: '384', rows: 2 },
      { place: 'United States', featureId: '840', rows: 1 },
    ],
    unmatched: [
      { place: 'Atlantis', rows: 2 },
      { place: 'Narnia', rows: 1 },
    ],
    ambiguous: [{ place: 'Congo', candidates: ['180', '178'] }],
    duplicates: [
      { featureId: '840', name: 'United States', rows: 2 },
      { featureId: '384', name: "Côte d'Ivoire", rows: 2 },
    ],
    ignored: [],
  });
});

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

it('writes no Region id for a matched map keyed on another column, so nothing offers it', () => {
  const project = preparedMap({ columns: ['State'] }, [], 'State');
  expect(project.spec.data).toEqual(sourceRows);
  const shipped = shippedData({
    ...project,
    published: { columns: 'chart', getTheData: ['State', 'Rate', REGION_KEY_FIELD] },
  });
  expect(shipped.offerableColumns).toEqual(['State', 'Rate', 'Note']);
  expect(shipped.getTheData?.columns).toEqual(['State', 'Rate']);
  expect(shipped.regionKeys).toBeUndefined();
  expect(profileColumns(project.spec)).toEqual({
    columns: [
      { field: 'State', type: 'text' },
      { field: 'Rate', type: 'number' },
      { field: 'Note', type: 'text' },
    ],
    numbers: 1,
    texts: 2,
    dates: 0,
  });
});

it('refuses a derive step that writes Region id on a matched map', () => {
  const project = preparedMap({ columns: ['State'] }, []);
  const writesRegionId: RecipeStep = {
    id: 'writes-region-id',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: '+', field: 'Rate', field2: 'Rate' }, as: REGION_KEY_FIELD },
  };
  expect(() => prepareSpec(project, [writesRegionId])).toThrow(
    new ProjectFormatError(
      '“Region id” is the name the map gives its matched regions. Use another column name.',
    ),
  );
});

it('matches rows around an object cell, which is the unmatched empty place', () => {
  const { keys, report } = matchRegions(
    [{ State: 'California' }, { State: objectCell }, { State: [['Texas']] }, { State: 'Texas' }],
    { columns: ['State'] },
    featureIndex(statesGeo),
  );
  expect(keys).toEqual(['06', null, null, '48']);
  expect(report).toEqual({
    regions: 2,
    matched: [
      { place: 'California', featureId: '06', rows: 1 },
      { place: 'Texas', featureId: '48', rows: 1 },
    ],
    unmatched: [{ place: '', rows: 2 }],
    ambiguous: [],
    duplicates: [],
    ignored: [],
  });
});

it('keys the other rows of a matched map when one place cell is an object', () => {
  // Preserve the imported map geometry and channels without gallery defaults.
  const project = newProject({
    type: 'map',
    geo: statesGeo,
    data: [
      { State: 'California', Rate: 9 },
      { State: objectCell, Rate: 5 },
      { State: 'Texas', Rate: 3 },
    ],
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
  });
  const prepared = prepareProject(
    {
      ...project,
      sourceKey: undefined,
      geography: { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
    },
    [],
  );
  expect(prepared.spec.data).toEqual([
    { State: 'California', Rate: 9, [REGION_KEY_FIELD]: '06' },
    { State: objectCell, Rate: 5, [REGION_KEY_FIELD]: null },
    { State: 'Texas', Rate: 3, [REGION_KEY_FIELD]: '48' },
  ]);
});
