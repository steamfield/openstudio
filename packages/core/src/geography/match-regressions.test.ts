import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { LOADED_SETS, US_STATES, WORLD_COUNTRIES } from '../../test/fixtures/map-geographies';
import { profileColumns } from '../chart-types/assign';
import { ProjectFormatError } from '../errors';
import { newChartFromText } from '../new-chart';
import { applyOperation } from '../operations/apply';
import { prepareSpec } from '../prepare-spec';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { RecipeStep } from '../recipe/types';
import { shippedData } from '../shipped-data';
import { mapOf } from '../spec-kind';
import { featureIndex } from './feature-index';
import { matchRegions, suggestMatchColumns } from './match';
import {
  type BundledGeographyId,
  type GeographyMatch,
  REGION_KEY_FIELD,
  type RegionProperties,
} from './types';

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

/**
 * A map matched on `State`, prepared with `recipe` and keyed on `key`. `newProject` copies the
 * key into `sourceKey`, which the fixture clears as the scaffold's map fixtures do.
 */
function preparedMap(
  match: GeographyMatch,
  recipe: RecipeStep[],
  key = REGION_KEY_FIELD,
): StudioProject {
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

/** Two counties named alike, each enriched with its state's id and the terms its state answers to. */
const countyGeo = (counties: (RegionProperties & { id: string })[]): GeoMapSpec['geo'] => ({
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

const washingtonCounties = countyGeo([
  {
    id: '41067',
    name: 'Washington County',
    codes: ['41067'],
    aliases: [],
    parent: '41',
    parentTerms: ['Oregon', 'OR'],
  },
  {
    id: '49053',
    name: 'Washington County',
    codes: ['49053'],
    aliases: [],
    parent: '49',
    parentTerms: ['Utah', 'UT'],
  },
]);

it('resolves a county through its state name, postal code or id, and only the right state', () => {
  const index = featureIndex(washingtonCounties);
  const lookups = ['Oregon', 'OR', '41', 'oregon ', 'Texas', 'TX', '48'].map((parent) => [
    parent,
    index.lookup('Washington County', parent),
  ]);
  expect(lookups).toEqual([
    ['Oregon', ['41067']],
    ['OR', ['41067']],
    ['41', ['41067']],
    ['oregon ', ['41067']],
    ['Texas', []],
    ['TX', []],
    ['48', []],
  ]);
});

it('reports a county named in two states as ambiguous when no state is given', () => {
  const { keys, report } = matchRegions(
    [{ County: 'Washington County' }],
    { columns: ['County'] },
    featureIndex(washingtonCounties),
  );
  expect(keys).toEqual([null]);
  expect(report).toEqual({
    regions: 2,
    matched: [],
    unmatched: [],
    ambiguous: [{ place: 'Washington County', candidates: ['41067', '49053'] }],
    duplicates: [],
    ignored: [],
  });
});

/** A JSON-imported cell with no usable string form: `String()` throws on it. */
const objectCell = JSON.parse('{"toString": 1}') as DataRow[string];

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

it('suggests the place column past a column of object cells', () => {
  const rows = [
    { Detail: objectCell, State: 'California' },
    { Detail: { nested: true }, State: 'Texas' },
  ];
  const index = featureIndex(statesGeo);
  expect(suggestMatchColumns(rows, ['Detail'], index)).toEqual([]);
  expect(suggestMatchColumns(rows, ['Detail', 'State'], index)).toEqual(['State']);
});

it('keys the other rows of a matched map when one place cell is an object', () => {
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

/**
 * The place and value columns `chartType.choose` picks for a choropleth over a pasted table, with
 * the set loaded: what `suggestMatchColumns` decides, read where an author sees it.
 */
function chosenColumns(csv: string, geography: BundledGeographyId) {
  const chosen = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type: 'choropleth', geography } },
    { now: () => 0, newId: () => 'id', geography: LOADED_SETS },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  const map = mapOf(chosen.project.spec);
  return { place: chosen.project.geography?.match?.columns, value: map?.encoding.color?.field };
}

/** Counties as `us-counties` names them, with Anchorage, whose code 02020 reads like the year 2020. */
const someCounties = countyGeo([
  { id: '01001', name: 'Autauga County', codes: ['01001'], aliases: [], parent: '01' },
  { id: '01003', name: 'Baldwin County', codes: ['01003'], aliases: [], parent: '01' },
  { id: '02020', name: 'Anchorage', codes: ['02020'], aliases: [], parent: '02' },
  { id: '13303', name: 'Washington County', codes: ['13303'], aliases: [], parent: '13' },
  { id: '41067', name: 'Washington County', codes: ['41067'], aliases: [], parent: '41' },
  { id: '48201', name: 'Harris County', codes: ['48201'], aliases: [], parent: '48' },
]);

/** The column `suggestMatchColumns` picks from a pasted table's prepared rows. */
function suggestedFor(csv: string, geo: GeoMapSpec['geo']): string[] {
  const rows = newChartFromText(csv).spec.data;
  return suggestMatchColumns(rows, csv.split('\n')[0].split(','), featureIndex(geo));
}

describe('suggested place column among columns that could all be places', () => {
  it('keeps a numeric FIPS column that matches every row over county names that match one', () => {
    const csv = [
      'FIPS,County,Population',
      '1001,Autauga County,58000',
      '1003,Baldwin Co.,231000',
      '48201,Harris Co.,4700000',
      '13303,Washington County,20000',
      '41067,Washington County,600000',
    ].join('\n');
    expect(suggestedFor(csv, someCounties)).toEqual(['FIPS']);
  });

  it('keeps FIPS over a Year column whose one value reads as a county code', () => {
    const csv = [
      'Year,FIPS,Population',
      '2020,1001,58000',
      '2020,1003,231000',
      '2020,48201,4700000',
      '2020,13303,20000',
      '2020,41067,600000',
    ].join('\n');
    expect(suggestedFor(csv, someCounties)).toEqual(['FIPS']);
  });

  it('matches on State, not on a ZIP code column beside it', () => {
    const csv = 'ZIP,State,Rate\n35004,Alabama,2.9\n90001,California,5.4\n30301,Georgia,3.5';
    expect(suggestedFor(csv, US_STATES.geo)).toEqual(['State']);
  });

  it('matches on Country names over numeric ISO codes that match the same rows', () => {
    const csv = [
      'ISO,Country,GDP',
      '76,Brazil,1.9',
      '124,Canada,2.1',
      '250,France,2.8',
      '276,Germany,4.1',
    ].join('\n');
    expect(suggestedFor(csv, WORLD_COUNTRIES.geo)).toEqual(['Country']);
  });
});

describe('suggested place column beside a numeric measure', () => {
  it('matches on State, not on whole-number rates that happen to be state codes', () => {
    const csv = [
      'State,Rate',
      'Alabama,6',
      'California,1',
      'Georgia,6',
      'Ohio,1',
      'Texas,1',
      'Puerto Rico,6',
      'Guam,6',
      'Narnia,0',
    ].join('\n');
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['State'], value: 'Rate' });
  });

  it('matches on a FIPS column written as numbers and colors by the rate', () => {
    const csv = 'FIPS,Rate\n1,2.9\n6,5.4\n13,3.5\n48,4.2\n39,3.9';
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Rate' });
  });

  it('keeps the FIPS column when a few whole-number rates also look like codes', () => {
    const csv = [
      'Region,FIPS,Rate',
      'South,1,1',
      'West,6,6',
      'South,13,0',
      'South,48,7',
      'Midwest,39,2',
    ].join('\n');
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Rate' });
  });

  it('matches counties on the County and State columns, never on the rate', () => {
    const csv = [
      'County,State,Rate',
      'Washington County,Oregon,1',
      'Multnomah County,Oregon,2',
      'Washington County,Georgia,3',
    ].join('\n');
    // The two Washington Counties match only under their state, so the pair beats County alone.
    expect(chosenColumns(csv, 'us-counties')).toEqual({
      place: ['County', 'State'],
      value: 'Rate',
    });
  });

  it('matches on the only numeric column when it is the only column that matches', () => {
    const csv = 'Note,FIPS\nfirst,1\nsecond,6\nthird,48';
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Note' });
  });
});
