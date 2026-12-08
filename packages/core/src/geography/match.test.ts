import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { featureIndex } from './feature-index';
import { matchRegions, suggestMatchColumns } from './match';
import { UNATTACHED_TOPOLOGY } from './types';

interface Place {
  id: string;
  name: string;
  codes?: string[];
  aliases?: string[];
  parent?: string;
}

/** A hand-written topology whose features carry the enriched properties the matcher reads. */
function geoOf(places: Place[]): GeoMapSpec['geo'] {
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

const states = () =>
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
const world = () =>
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

const countyPlaces: Place[] = [
  { id: '41067', name: 'Washington County', parent: 'Oregon' },
  { id: '41039', name: 'Lane County', parent: 'Oregon' },
  { id: '49053', name: 'Washington County', parent: 'Utah' },
];
const counties = () => featureIndex(geoOf(countyPlaces));

const stateColumn = { columns: ['State'] };

function keysOf(
  places: unknown[],
  index = states(),
  column = 'State',
): ReturnType<typeof matchRegions>['keys'] {
  const rows: DataRow[] = places.map((place) => ({ [column]: place }) as DataRow);
  return matchRegions(rows, { columns: [column] }, index).keys;
}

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
    const rows = [
      { State: 'Georgia' },
      { State: 'Texsa' },
      { State: 'California' },
      { State: 'Atlantis' },
    ];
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
  const two = matchRegions([{ State: 'Texas' }, { State: 'Texas' }], stateColumn, states());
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

describe('suggestMatchColumns', () => {
  it('picks the column with the most matches', () => {
    const rows = [
      { Label: 'Texas', Short: 'TX', Note: 'x', Rate: 1 },
      { Label: 'California', Short: 'CA', Note: 'y', Rate: 2 },
      { Label: 'Georgia', Short: 'GA', Note: 'z', Rate: 3 },
      { Label: 'Atlantis', Short: 'NY', Note: 'w', Rate: 4 },
    ];
    expect(suggestMatchColumns(rows, ['Note', 'Rate', 'Short', 'Label'], states())).toEqual([
      'Short',
    ]);
    expect(suggestMatchColumns(rows, ['Note', 'Rate', 'Label'], states())).toEqual(['Label']);
  });

  it('prefers a text column over a number column on a tie', () => {
    const rows = [
      { Number: 6, Letters: 'CA' },
      { Number: 48, Letters: 'TX' },
      { Number: 13, Letters: 'GA' },
    ];
    expect(suggestMatchColumns(rows, ['Number', 'Letters'], states())).toEqual(['Letters']);
  });

  it('returns no column when none matches more than half its rows', () => {
    const rows = [
      { Place: 'Texas', Other: 'Nowhere' },
      { Place: 'California', Other: 'Nothing' },
      { Place: 'Atlantis', Other: 'Narnia' },
      { Place: 'Narnia', Other: 'Texas' },
    ];
    expect(suggestMatchColumns(rows, ['Place', 'Other'], states())).toEqual([]);
  });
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
