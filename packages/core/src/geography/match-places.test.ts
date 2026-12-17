/** Matching places to features: names, codes, aliases, ambiguity, assignment, ignored places, duplicates and the feature index. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { featureIndex } from './feature-index';
import { duplicateAliases, matchRegions } from './match';
import { counties, countyGeo, geoOf, states, world } from './match.test-support';
import { UNATTACHED_TOPOLOGY } from './types';

const stateColumn = { columns: ['State'] };

function keysOf(
  places: unknown[],
  index = states(),
  column = 'State',
): ReturnType<typeof matchRegions>['keys'] {
  const rows: DataRow[] = places.map((place) => ({ [column]: place }) as DataRow);
  return matchRegions(rows, { columns: [column] }, index).keys;
}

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

describe('names', () => {
  it('match ignoring case, surrounding and repeated space, diacritics and punctuation', () => {
    expect(
      keysOf(
        [
          "Côte d'Ivoire",
          "côte d'ivoire",
          'Cote dIvoire',
          '  COTE   D’IVOIRE  ',
          "Cote d'Ivoire",
          'Cote Ivoire',
        ],
        world(),
      ),
    ).toEqual(['384', '384', '384', '384', '384', null]);
  });

  it('match a name with the same text in another case on a plain feature', () => {
    expect(keysOf(['texas', ' TEXAS ', 'New  York', 'new york.'])).toEqual([
      '48',
      '48',
      '36',
      '36',
    ]);
  });
});

describe('codes', () => {
  it('match ignoring case, and a numeric code with or without leading zeros', () => {
    expect(keysOf(['CA', 'ca', 'Tx', '6', '06', '006', '48', '13', '7'])).toEqual([
      '06',
      '06',
      '48',
      '06',
      '06',
      '06',
      '48',
      '13',
      null,
    ]);
  });

  it('match a number cell like its text', () => {
    expect(keysOf([6, 48, 1, 7])).toEqual(['06', '48', '01', null]);
  });
});

it('matches aliases, and a place reachable by name and alias is not ambiguous', () => {
  const { keys, report } = matchRegions(
    [
      { Country: 'USA' },
      { Country: 'United States' },
      { Country: 'US' },
      { Country: 'Ivory Coast' },
    ],
    { columns: ['Country'] },
    world(),
  );
  expect(keys).toEqual(['840', '840', '840', '384']);
  expect(report.ambiguous).toEqual([]);
});

it('reports a place that normalizes to two features as ambiguous with both candidates and a null key', () => {
  const { keys, report } = matchRegions(
    [{ Country: 'Congo' }, { Country: 'USA' }, { Country: 'Congo' }],
    { columns: ['Country'] },
    world(),
  );
  expect(keys).toEqual([null, '840', null]);
  expect(report.ambiguous).toEqual([{ place: 'Congo', candidates: ['180', '178'] }]);
  expect(report.matched).toEqual([{ place: 'USA', featureId: '840', rows: 1 }]);
  expect(report.unmatched).toEqual([]);
});

describe('assign', () => {
  it('wins over automatic matching and an assignment to a missing feature is unmatched', () => {
    const rows = dataTable([
      { State: 'Georgia' },
      { State: 'Texsa' },
      { State: 'California' },
      { State: 'Atlantis' },
    ]).rows;
    const { keys, report } = matchRegions(
      rows,
      { columns: ['State'], assign: { Georgia: '06', Texsa: '48', Atlantis: '99' } },
      states(),
    );
    expect(keys).toEqual(['06', '48', '06', null]);
    expect(report).toEqual({
      regions: 5,
      matched: [
        { place: 'Georgia', featureId: '06', rows: 1 },
        { place: 'Texsa', featureId: '48', rows: 1 },
        { place: 'California', featureId: '06', rows: 1 },
      ],
      unmatched: [{ place: 'Atlantis', rows: 1 }],
      ambiguous: [],
      duplicates: [{ featureId: '06', name: 'California', rows: 2 }],
      ignored: [],
    });
  });
});

it('gives an ignored place a null key and lists it as ignored, not unmatched', () => {
  const { keys, report } = matchRegions(
    [{ State: 'Texas' }, { State: 'Unknown' }, { State: 'California' }],
    { columns: ['State'], ignore: ['Texas', 'Unknown'] },
    states(),
  );
  expect(keys).toEqual([null, null, '06']);
  expect(report).toEqual({
    regions: 5,
    matched: [{ place: 'California', featureId: '06', rows: 1 }],
    unmatched: [],
    ambiguous: [],
    duplicates: [],
    ignored: ['Texas', 'Unknown'],
  });
});

it('keys both rows on one feature and lists the feature once in duplicates with two rows', () => {
  const { keys, report } = matchRegions(
    [{ State: 'Texas' }, { State: 'California' }, { State: 'Texas' }, { State: 'TX' }],
    stateColumn,
    states(),
  );
  expect(keys).toEqual(['48', '06', '48', '48']);
  expect(report.duplicates).toEqual([{ featureId: '48', name: 'Texas', rows: 3 }]);
  expect(duplicateAliases(report)).toEqual(new Map([['48', ['Texas', 'TX']]]));
  const two = matchRegions([{ State: 'Texas' }, { State: 'Texas' }], stateColumn, states());
  expect(duplicateAliases(two.report)).toEqual(new Map());
  expect(two.report.duplicates).toEqual([{ featureId: '48', name: 'Texas', rows: 2 }]);
});

it('counts empty and null place cells once as unmatched under the place ""', () => {
  const { keys, report } = matchRegions(
    [{ State: '' }, { State: null }, { State: 'Texas' }, { State: '' }],
    stateColumn,
    states(),
  );
  expect(keys).toEqual([null, null, '48', null]);
  expect(report.unmatched).toEqual([{ place: '', rows: 3 }]);
  expect(report.matched).toEqual([{ place: 'Texas', featureId: '48', rows: 1 }]);
});

it('gives every row a null key and reports each place unmatched when the match column is missing', () => {
  const { keys, report } = matchRegions(
    [{ State: 'Texas' }, { State: 'California' }],
    { columns: ['Place'] },
    states(),
  );
  expect(keys).toEqual([null, null]);
  expect(report.matched).toEqual([]);
  expect(report.unmatched).toEqual([{ place: '', rows: 2 }]);
});

describe('featureIndex', () => {
  const geo = geoOf([{ id: '48', name: 'Texas', codes: ['48', 'TX'] }]);

  it('returns the same object for the same features and a new one for different features', () => {
    const first = featureIndex(geo);
    expect(featureIndex({ ...geo })).toBe(first);
    expect(featureIndex({ ...geo, features: structuredClone(geo.features) })).not.toBe(first);
  });

  it('looks places up in topology order, by name, code and alias', () => {
    expect(world().lookup('Congo')).toEqual(['180', '178']);
    expect(world().lookup("cote d'ivoire")).toEqual(['384']);
    expect(world().lookup('Nowhere')).toEqual([]);
    expect(counties().lookup('Washington County')).toEqual(['41067', '49053']);
    expect(counties().lookup('washington county', 'utah')).toEqual(['49053']);
  });

  it('matches nothing for the placeholder that stands in for unattached boundaries', () => {
    const unattached = featureIndex({ features: UNATTACHED_TOPOLOGY, idField: 'id' });
    expect(unattached.lookup('-')).toEqual([]);
    expect(unattached.lookup('Texas')).toEqual([]);
    const { keys, report } = matchRegions([{ State: 'Texas' }], stateColumn, unattached);
    expect(keys).toEqual([null]);
    expect(report.unmatched).toEqual([{ place: 'Texas', rows: 1 }]);
  });

  it('indexes a GeoJSON feature collection from its features', () => {
    const index = featureIndex({
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: '48',
            properties: { name: 'Texas', codes: ['48', 'TX'], aliases: [] },
            geometry: null,
          },
        ],
      },
      idField: 'id',
    });
    expect(index.lookup('TX')).toEqual(['48']);
    expect(index.lookup('texas')).toEqual(['48']);
  });

  it('keys unenriched features by their idField property, as OpenChart joins them, and finds them by either id', () => {
    const bare = featureIndex({
      features: {
        type: 'Topology',
        objects: {
          places: {
            type: 'GeometryCollection',
            geometries: [
              { type: 'Polygon', id: '06', properties: { code: 'CAL' }, arcs: [[0]] },
              { type: 'Polygon', id: '48', properties: { code: 'TEX' }, arcs: [[0]] },
            ],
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
      idField: 'code',
    });
    expect(bare.lookup('06')).toEqual(['CAL']);
    expect(bare.lookup('6')).toEqual(['CAL']);
    expect(bare.lookup('tex')).toEqual(['TEX']);
  });

  it('keys an enriched set with a custom idField by that property', () => {
    const byName = featureIndex({
      ...geoOf([
        { id: '06', name: 'California', codes: ['06', 'CA'] },
        { id: '48', name: 'Texas', codes: ['48', 'TX'] },
      ]),
      idField: 'name',
    });
    expect(keysOf(['TX', 'california', '6', 'Atlantis'], byName)).toEqual([
      'Texas',
      'California',
      'California',
      null,
    ]);
    expect(byName.features).toEqual([
      { id: 'California', name: 'California' },
      { id: 'Texas', name: 'Texas' },
    ]);
  });
});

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
