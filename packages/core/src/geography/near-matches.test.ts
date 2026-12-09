import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { US_COUNTIES } from '../../test/fixtures/map-geographies';
import { editDistance } from './edit-distance';
import { featureIndex } from './feature-index';
import { matchRegions } from './match';

const STATE_NAMES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'District of Columbia',
  'Florida',
  'Georgia',
  'Hawaii',
  'Idaho',
  'Illinois',
  'Indiana',
  'Iowa',
  'Kansas',
  'Kentucky',
  'Louisiana',
  'Maine',
  'Maryland',
  'Massachusetts',
  'Michigan',
  'Minnesota',
  'Mississippi',
  'Missouri',
  'Montana',
  'Nebraska',
  'Nevada',
  'New Hampshire',
  'New Jersey',
  'New Mexico',
  'New York',
  'North Carolina',
  'North Dakota',
  'Ohio',
  'Oklahoma',
  'Oregon',
  'Pennsylvania',
  'Rhode Island',
  'South Carolina',
  'South Dakota',
  'Tennessee',
  'Texas',
  'Utah',
  'Vermont',
  'Virginia',
  'Washington',
  'West Virginia',
  'Wisconsin',
  'Wyoming',
];

/** The 50 states and DC as a topology with the enriched names the matcher reads; ids are 1 up. */
function statesGeo(): GeoMapSpec['geo'] {
  return {
    features: {
      type: 'Topology',
      objects: {
        states: {
          type: 'GeometryCollection',
          geometries: STATE_NAMES.map((name, i) => ({
            type: 'Polygon',
            id: String(i + 1),
            properties: { name, codes: [String(i + 1)], aliases: [] },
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
}

const states = featureIndex(statesGeo());
const idOf = (name: string) => String(STATE_NAMES.indexOf(name) + 1);

/** The unmatched list of a one-column report over `places`, each place on its own row. */
function unmatchedOf(places: string[]) {
  const rows: DataRow[] = places.map((State) => ({ State }));
  return matchRegions(rows, { columns: ['State'] }, states).report.unmatched;
}

describe('near matches in the match report', () => {
  it('offers the region a typo, a swap or a cut word with a period most likely meant', () => {
    expect(unmatchedOf(['Pennsylvnia', 'Pennsylvaina', 'N. Carolina', 'Wyomin'])).toEqual([
      { place: 'Pennsylvnia', rows: 1, near: [idOf('Pennsylvania')] },
      { place: 'Pennsylvaina', rows: 1, near: [idOf('Pennsylvania')] },
      { place: 'N. Carolina', rows: 1, near: [idOf('North Carolina')] },
      { place: 'Wyomin', rows: 1, near: [idOf('Wyoming')] },
    ]);
  });

  it('offers nothing for a place too far from every region or too short to tell', () => {
    expect(unmatchedOf(['Narnia', 'United States', 'Io', 'Wa', 'Ohioooo', ''])).toEqual([
      { place: 'Narnia', rows: 1 },
      { place: 'United States', rows: 1 },
      { place: 'Io', rows: 1 },
      { place: 'Wa', rows: 1 },
      { place: 'Ohioooo', rows: 1 },
      { place: '', rows: 1 },
    ]);
  });

  it('keeps a near match within a third of the place: one edit for a five-letter name', () => {
    expect(unmatchedOf(['Idaoh', 'Iwoa', 'Utha', 'Main'])).toEqual([
      { place: 'Idaoh', rows: 1, near: [idOf('Idaho')] },
      { place: 'Iwoa', rows: 1, near: [idOf('Iowa')] },
      { place: 'Utha', rows: 1, near: [idOf('Utah')] },
      { place: 'Main', rows: 1, near: [idOf('Maine')] },
    ]);
    expect(unmatchedOf(['Idhoa'])).toEqual([{ place: 'Idhoa', rows: 1 }]);
  });

  it('lists two candidates closest first, and skips a region another row matched', () => {
    // "W. Virginia" cuts West short (one edit) and is two edits from Virginia.
    expect(unmatchedOf(['W. Virginia'])).toEqual([
      { place: 'W. Virginia', rows: 1, near: [idOf('West Virginia'), idOf('Virginia')] },
    ]);
    expect(unmatchedOf(['W. Virginia', 'West Virginia'])).toEqual([
      { place: 'W. Virginia', rows: 1, near: [idOf('Virginia')] },
    ]);
  });

  it('still offers a region another row matched when it is the only candidate', () => {
    expect(unmatchedOf(['Pennsylvania', 'Pennsylvnia'])).toEqual([
      { place: 'Pennsylvnia', rows: 1, near: [idOf('Pennsylvania')] },
    ]);
  });

  it('looks for a county only under its own state', () => {
    const rows: DataRow[] = [
      { County: 'Washingtn County', State: 'Oregon' },
      { County: 'Washingtn County', State: 'Narnia' },
    ];
    const { report } = matchRegions(
      rows,
      { columns: ['County', 'State'] },
      featureIndex(US_COUNTIES.geo),
    );
    expect(report.unmatched).toEqual([
      { place: 'Washingtn County, Oregon', rows: 1, near: ['41067'] },
      { place: 'Washingtn County, Narnia', rows: 1 },
    ]);
  });

  it('builds the report for 3,000 unmatched places within a frame or two', () => {
    const places = Array.from({ length: 3000 }, (_, i) => `Pennsylvnia ${i}`);
    const start = performance.now();
    const unmatched = unmatchedOf(places);
    const elapsed = performance.now() - start;
    expect(unmatched).toHaveLength(3000);
    expect(elapsed).toBeLessThan(250);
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
