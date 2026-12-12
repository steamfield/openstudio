import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { US_COUNTIES } from '../../test/fixtures/map-geographies';
import { dataTable } from '../../test/generate/tables-custom';
import { countingNameReads } from '../../test/name-reads';
import { editDistance } from './edit-distance';
import { featureIndex } from './feature-index';
import { matchRegions } from './match';
import { withNearMatches } from './near-matches';
import type { FeatureIndex, GeographyMatch } from './types';

/** A region as its bundled names table writes it. */
type Row = [id: string, name: string, aliases?: string[]];

/** A topology over `rows` with the enriched names the matcher reads; every shape is one square. */
function setOf(objectKey: string, rows: Row[]): FeatureIndex {
  const geo: GeoMapSpec['geo'] = {
    features: {
      type: 'Topology',
      objects: {
        [objectKey]: {
          type: 'GeometryCollection',
          geometries: rows.map(([id, name, aliases = []]) => ({
            type: 'Polygon',
            id,
            properties: { name, codes: [id], aliases },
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
    objectKey,
    idField: 'id',
  };
  return featureIndex(geo);
}

/** The 50 states and DC, with the short aliases `names/us.ts` gives them. */
const STATES: Row[] = [
  ['01', 'Alabama', ['Ala.']],
  ['02', 'Alaska'],
  ['04', 'Arizona', ['Ariz.']],
  ['05', 'Arkansas', ['Ark.']],
  ['06', 'California', ['Calif.']],
  ['08', 'Colorado', ['Colo.']],
  ['09', 'Connecticut', ['Conn.']],
  ['10', 'Delaware', ['Del.']],
  ['11', 'District of Columbia', ['D.C.', 'Washington DC']],
  ['12', 'Florida', ['Fla.']],
  ['13', 'Georgia', ['Ga.']],
  ['15', 'Hawaii'],
  ['16', 'Idaho'],
  ['17', 'Illinois', ['Ill.']],
  ['18', 'Indiana', ['Ind.']],
  ['19', 'Iowa'],
  ['20', 'Kansas', ['Kan.']],
  ['21', 'Kentucky', ['Ky.']],
  ['22', 'Louisiana', ['La.']],
  ['23', 'Maine'],
  ['24', 'Maryland', ['Md.']],
  ['25', 'Massachusetts', ['Mass.']],
  ['26', 'Michigan', ['Mich.']],
  ['27', 'Minnesota', ['Minn.']],
  ['28', 'Mississippi', ['Miss.']],
  ['29', 'Missouri', ['Mo.']],
  ['30', 'Montana', ['Mont.']],
  ['31', 'Nebraska', ['Neb.']],
  ['32', 'Nevada', ['Nev.']],
  ['33', 'New Hampshire', ['N.H.']],
  ['34', 'New Jersey', ['N.J.']],
  ['35', 'New Mexico', ['N.M.']],
  ['36', 'New York', ['N.Y.']],
  ['37', 'North Carolina', ['N.C.']],
  ['38', 'North Dakota', ['N.D.']],
  ['39', 'Ohio'],
  ['40', 'Oklahoma', ['Okla.']],
  ['41', 'Oregon', ['Ore.']],
  ['42', 'Pennsylvania', ['Pa.']],
  ['44', 'Rhode Island', ['R.I.']],
  ['45', 'South Carolina', ['S.C.']],
  ['46', 'South Dakota', ['S.D.']],
  ['47', 'Tennessee', ['Tenn.']],
  ['48', 'Texas', ['Tex.']],
  ['49', 'Utah'],
  ['50', 'Vermont', ['Vt.']],
  ['51', 'Virginia', ['Va.']],
  ['53', 'Washington', ['Wash.']],
  ['54', 'West Virginia', ['W.Va.']],
  ['55', 'Wisconsin', ['Wis.']],
  ['56', 'Wyoming', ['Wyo.']],
];

/** The countries the world examples could be confused with, as `names/world.ts` names them. */
const WORLD: Row[] = [
  ['036', 'Australia'],
  ['040', 'Austria'],
  ['170', 'Colombia'],
  ['270', 'Gambia', ['The Gambia']],
  ['352', 'Iceland'],
  ['356', 'India'],
  ['372', 'Ireland', ['Republic of Ireland']],
  ['516', 'Namibia'],
  ['616', 'Poland'],
  ['642', 'Romania'],
  ['706', 'Somalia'],
  ['894', 'Zambia'],
];

/** The European countries among them, as `names/europe.ts` keeps them. */
const EUROPE: Row[] = [
  ['040', 'Austria'],
  ['352', 'Iceland'],
  ['372', 'Ireland', ['Republic of Ireland']],
  ['616', 'Poland'],
  ['642', 'Romania'],
];

/** Counties named Columbia, as `names/us-counties.ts` writes them: a name with no suffix. */
const COUNTIES: Row[] = [
  ['41009', 'Columbia'],
  ['55021', 'Columbia'],
];

const states = setOf('states', STATES);
const world = setOf('countries', WORLD);
const europe = setOf('countries', EUROPE);
const counties = setOf('counties', COUNTIES);
/** Each set with the other bundled sets beside it, as the editor passes them. */
const OTHERS = new Map([
  [states, [world, europe, counties]],
  [world, [states, europe, counties]],
  [europe, [states, world, counties]],
]);

const SHOWN = new Map([...STATES, ...WORLD].map(([id, name]) => [id, name] as const));

/** Each place's near matches by region name, one place per row of a one-column table. */
function nearOf(places: string[], index: FeatureIndex) {
  const rows: DataRow[] = places.map((Place) => ({ Place }));
  const match: GeographyMatch = { columns: ['Place'] };
  const report = matchRegions(rows, match, index).report;
  return withNearMatches(report, match, index, OTHERS.get(index)).unmatched.map(
    ({ place, near = [], taken }) => ({
      place,
      near: near.map((id) => SHOWN.get(id)),
      ...(taken ? { taken: taken.map((id) => SHOWN.get(id)) } : {}),
    }),
  );
}

describe('near matches', () => {
  it.each([
    { set: 'world', index: world, place: 'Nambia', near: ['Namibia'] },
    { set: 'world', index: world, place: 'Austrlia', near: ['Australia', 'Austria'] },
    { set: 'world', index: world, place: 'Irland', near: ['Ireland'] },
    { set: 'world', index: world, place: 'Indiana', near: [] },
    { set: 'world', index: world, place: 'Columbia', near: [] },
    { set: 'US states', index: states, place: 'All', near: [] },
    { set: 'Europe', index: europe, place: 'Somalia', near: [] },
    { set: 'Europe', index: europe, place: 'Australia', near: [] },
    { set: 'US states', index: states, place: 'Pennsylvnia', near: ['Pennsylvania'] },
    { set: 'US states', index: states, place: 'Pennsylvaina', near: ['Pennsylvania'] },
    { set: 'US states', index: states, place: 'N. Carolina', near: ['North Carolina'] },
    {
      set: 'US states',
      index: states,
      place: 'W. Virginia',
      near: ['West Virginia', 'Virginia'],
    },
    { set: 'US states', index: states, place: 'Narnia', near: [] },
    { set: 'US states', index: states, place: 'United States', near: [] },
  ])('offers $near for “$place” on $set', ({ index, place, near }) => {
    expect(nearOf([place], index)).toEqual([{ place, near }]);
  });

  it('allows one edit under 8 letters and two from 8, at most a third of the place', () => {
    expect(
      nearOf(['Idaoh', 'Main', 'Idhoa', 'Ohioooo', 'Io', 'Massachusets', 'Masachusets'], states),
    ).toEqual([
      { place: 'Idaoh', near: ['Idaho'] },
      { place: 'Main', near: ['Maine'] },
      { place: 'Idhoa', near: [] },
      { place: 'Ohioooo', near: [] },
      { place: 'Io', near: [] },
      { place: 'Massachusets', near: ['Massachusetts'] },
      { place: 'Masachusets', near: ['Massachusetts'] },
    ]);
  });

  it('ranks by distance, then shared start, then an added letter before a removed one, then name', () => {
    // Pairs of names one edit from each place, each pair split by one rule alone.
    const ranking = setOf('regions', [
      ['1', 'Lyons'],
      ['2', 'Lona'],
      ['3', 'Niger'],
      ['4', 'Nigeria'],
      ['5', 'Iran'],
      ['6', 'Iraq'],
      ['7', 'Uri'],
    ]);
    const names = new Map([...ranking.features].map(({ id, name }) => [id, name]));
    const match: GeographyMatch = { columns: ['Place'] };
    const rows = ['Lyona', 'Nigera', 'Irab', 'Ur'].map((Place) => ({ Place }));
    const { unmatched } = withNearMatches(
      matchRegions(rows, match, ranking).report,
      match,
      ranking,
    );
    expect(
      unmatched.map(({ place, near = [] }) => [place, near.map((id) => names.get(id))]),
    ).toEqual([
      // Lyons shares "lyon" though a letter changed; Lona shares "l", though a removed letter and its
      // name would rank it first.
      ['Lyona', ['Lyons', 'Lona']],
      // Both share "niger"; a letter added ranks before one removed, though Niger sorts first.
      ['Nigera', ['Nigeria', 'Niger']],
      ['Irab', ['Iran', 'Iraq']],
      // Two letters allow no edit at all: a third of 2 rounds down to none.
      ['Ur', []],
    ]);
  });

  it('offers a region whose first letter differs only when the first two letters are swapped', () => {
    expect(nearOf(['Hoio', 'Zennsylvania', 'Kansa'], states)).toEqual([
      { place: 'Hoio', near: ['Ohio'] },
      { place: 'Zennsylvania', near: [] },
      { place: 'Kansa', near: ['Kansas'] },
    ]);
  });

  it('gives each unmatched place of one table its own near matches, closest first, and none to one with none', () => {
    expect(nearOf(['Texas', 'W. Virginia', 'Narnia'], states)).toEqual([
      { place: 'W. Virginia', near: ['West Virginia', 'Virginia'] },
      { place: 'Narnia', near: [] },
    ]);
  });

  it('keeps a region another row matched, flagged as taken', () => {
    expect(nearOf(['Pennsylvania', 'Pennsylvnia', 'W. Virginia', 'West Virginia'], states)).toEqual(
      [
        { place: 'Pennsylvnia', near: ['Pennsylvania'], taken: ['Pennsylvania'] },
        { place: 'W. Virginia', near: ['West Virginia', 'Virginia'], taken: ['West Virginia'] },
      ],
    );
  });

  it('looks for a county only under its own state, and not without one', () => {
    // Pasting these cells would change their types or values.
    const rows: DataRow[] = [
      { County: 'Washingtn County', State: 'Oregon' },
      { County: 'Washingtn County', State: 'Narnia' },
      { County: 'Washingtn County', State: '' },
    ];
    const match: GeographyMatch = { columns: ['County', 'State'] };
    const index = featureIndex(US_COUNTIES.geo);
    const { report } = matchRegions(rows, match, index);
    expect(withNearMatches(report, match, index).unmatched).toEqual([
      { place: 'Washingtn County, Oregon', rows: 1, near: ['41067'] },
      { place: 'Washingtn County, Narnia', rows: 1 },
      { place: 'Washingtn County', rows: 1 },
    ]);
  });

  it('leaves the match report itself without near matches', () => {
    const rows: DataRow[] = dataTable([{ Place: 'Pennsylvnia' }, { Place: 'Texas' }]).rows;
    expect(matchRegions(rows, { columns: ['Place'] }, states).report).toEqual({
      regions: 51,
      matched: [{ place: 'Texas', featureId: '48', rows: 1 }],
      unmatched: [{ place: 'Pennsylvnia', rows: 1 }],
      ambiguous: [],
      duplicates: [],
      ignored: [],
    });
  });

  it('builds near matches for 3,000 unmatched places reading the state name list a fixed number of times', () => {
    const places = Array.from({ length: 3000 }, (_, i) => `Pennsylvnia ${i}`);
    const rows: DataRow[] = places.map((Place) => ({ Place }));
    const match: GeographyMatch = { columns: ['Place'] };
    const counted = countingNameReads(states);
    const { report } = matchRegions(rows, match, counted.index);
    const unmatched = withNearMatches(report, match, counted.index).unmatched;
    expect(unmatched).toEqual(places.map((place) => ({ place, rows: 1 })));
    // Filed once, each state's names are read once for all 3,000 places; comparing each place with
    // every name would read them 3,000 times. A bound on work, not time, holds on any host.
    expect(counted.reads()).toBeLessThanOrEqual(2 * states.named().length);
  });
});

describe('editDistance', () => {
  it('counts a swap of two neighbours as one edit and stops past the limit', () => {
    expect([
      editDistance('ohio', 'ohio', 2),
      editDistance('iwoa', 'iowa', 2),
      editDistance('pennsylvnia', 'pennsylvania', 2),
      editDistance('ab', 'ba', 2),
      editDistance('narnia', 'nevada', 2),
      editDistance('a', 'abcdef', 2),
    ]).toEqual([0, 1, 1, 1, 3, 3]);
  });
});
