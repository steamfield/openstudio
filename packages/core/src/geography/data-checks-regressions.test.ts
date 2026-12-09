import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { mapDataChecks } from './data-checks';
import { featureIndex } from './feature-index';

interface Place {
  id: string;
  name: string;
  codes?: string[];
  parent?: string;
  parentTerms?: string[];
}

/** A hand-written topology whose features carry the enriched properties the index reads. */
function geoOf(places: Place[]): GeoMapSpec['geo'] {
  return {
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: places.map(({ id, name, codes = [], parent, parentTerms }) => ({
            type: 'Polygon',
            id,
            properties: {
              name,
              codes,
              aliases: [],
              ...(parent === undefined ? {} : { parent }),
              ...(parentTerms === undefined ? {} : { parentTerms }),
            },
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

const usStates = {
  name: 'US states',
  keyParts: 1,
  index: featureIndex(
    geoOf([
      { id: '06', name: 'California', codes: ['06', 'CA'] },
      { id: '48', name: 'Texas', codes: ['48', 'TX'] },
      { id: '39', name: 'Ohio', codes: ['39', 'OH'] },
      { id: '49', name: 'Utah', codes: ['49', 'UT'] },
    ]),
  ),
} as const;

const oregon = { parent: '41', parentTerms: ['Oregon', 'OR', '41'] };
const utah = { parent: '49', parentTerms: ['Utah', 'UT', '49'] };
const usCounties = {
  name: 'US counties',
  keyParts: 2,
  index: featureIndex(
    geoOf([
      { id: '41039', name: 'Lane County', codes: ['41039'], ...oregon },
      { id: '41067', name: 'Washington County', codes: ['41067'], ...oregon },
      { id: '41005', name: 'Clackamas County', codes: ['41005'], ...oregon },
      { id: '49053', name: 'Washington County', codes: ['49053'], ...utah },
      { id: '49011', name: 'Davis County', codes: ['49011'], ...utah },
    ]),
  ),
} as const;

/** Symbol map rows at `points`, a list of latitude and longitude pairs. */
const pointRows = (points: [number, number][]): DataRow[] =>
  points.map(([Latitude, Longitude], position) => ({ Latitude, Longitude, Count: position + 1 }));
const pointFields = { Latitude: 'number', Longitude: 'number', Count: 'number' } as const;

describe('mapDataChecks regressions', () => {
  it('county names that are mostly ambiguous get county-needs-state, which explains no-place-column', () => {
    const issues = mapDataChecks({
      rows: [
        { County: 'Washington County', Rate: 10 },
        { County: 'Washington County', Rate: 20 },
        { County: 'Lane County', Rate: 30 },
      ],
      fields: { County: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usCounties,
    });
    expect(issues).toEqual([
      {
        code: 'county-needs-state',
        severity: 'blocks',
        message:
          'Counties like “Washington County” are in 2 states. Add a state column, or use 5-digit county codes (FIPS).',
        columns: ['County'],
        fixes: [{ kind: 'choose-columns' }],
      },
    ]);
  });

  it('no-place-column names no column when the closest matches no row', () => {
    const issues = mapDataChecks({
      rows: [{ Name: 'Narnia', Rate: 7 }],
      fields: { Name: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'no-place-column',
        severity: 'blocks',
        message: 'No column matches US states. Choose the column with your places, or another map.',
        columns: [],
        fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
      },
    ]);
  });

  it('one row off the map is named in the singular', () => {
    const issues = mapDataChecks({
      rows: pointRows([
        [40, -100],
        [40, 200],
        [35, -90],
      ]),
      fields: pointFields,
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'coordinates-out-of-range',
        severity: 'warns',
        message:
          '1 row has coordinates off the map: row 2. Latitude must be within ±90 and Longitude within ±180.',
        columns: ['Latitude', 'Longitude'],
        fixes: [{ kind: 'go-to-data' }],
      },
    ]);
  });

  it('a long list of rows off the map names the first five and counts the rest', () => {
    const offMap: [number, number][] = Array.from({ length: 12 }, () => [40, 190]);
    const issues = mapDataChecks({
      rows: pointRows([...offMap, [40, -100], [41, -101], [42, -102], [43, -103], [44, -104]]),
      fields: pointFields,
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'coordinates-out-of-range',
        severity: 'warns',
        message:
          '12 rows have coordinates off the map: rows 1, 2, 3, 4, 5 and 7 more. Latitude must be within ±90 and Longitude within ±180.',
        columns: ['Latitude', 'Longitude'],
        fixes: [{ kind: 'go-to-data' }],
      },
    ]);
  });

  /** A pasted store list, Lat and Lon as numbers, with `blanks` swapped in by row number. */
  function stores(blanks: Record<number, Partial<DataRow>> = {}): DataRow[] {
    const places: [string, number, number][] = [
      ['Austin', 30.27, -97.74],
      ['Boston', 42.36, -71.06],
      ['Chicago', 41.88, -87.63],
      ['Denver', 39.74, -104.99],
      ['Quito', 0, -78.47],
      ['Fresno', 36.74, -119.79],
      ['Gary', 41.59, -87.35],
      ['Houston', 29.76, -95.37],
    ];
    return places.map(([City, Lat, Lon], position) => ({
      City,
      Lat,
      Lon,
      Sales: position + 10,
      ...blanks[position + 1],
    }));
  }
  const storeFields = { City: 'text', Lat: 'number', Lon: 'number', Sales: 'number' } as const;

  it('rows with a blank latitude are named as not drawn, and a latitude of 0 is no blank', () => {
    const issues = mapDataChecks({
      rows: stores({ 3: { Lat: null }, 7: { Lat: '' } }),
      fields: storeFields,
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'coordinates-missing',
        severity: 'warns',
        message: '2 rows have no Lat and are not drawn: rows 3 and 7.',
        columns: ['Lat', 'Lon'],
        fixes: [{ kind: 'go-to-data' }],
      },
    ]);
  });

  it('one row missing its longitude and one its latitude are named together', () => {
    const issues = mapDataChecks({
      rows: stores({ 2: { Lon: null }, 5: { Lat: null } }),
      fields: storeFields,
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues.map(({ message }) => message)).toEqual([
      '2 rows have no Lat or Lon and are not drawn: rows 2 and 5.',
    ]);
  });

  it('a single blank row is named in the singular', () => {
    const issues = mapDataChecks({
      rows: stores({ 8: { Lon: undefined } }),
      fields: storeFields,
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues.map(({ message }) => message)).toEqual([
      '1 row has no Lon and is not drawn: row 8.',
    ]);
  });

  it('a table with no row that has both coordinates blocks the map', () => {
    const blankRows = Object.fromEntries(
      Array.from({ length: 8 }, (_, position) => [position + 1, { Lat: null }]),
    );
    const issues = mapDataChecks({
      rows: stores(blankRows),
      fields: storeFields,
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'coordinates-missing',
        severity: 'blocks',
        message:
          'No row has a number in both Lat and Lon, so no symbol is drawn. Fill them in, or choose the columns to place symbols by.',
        columns: ['Lat', 'Lon'],
        fixes: [{ kind: 'go-to-data' }, { kind: 'choose-columns' }],
      },
    ]);
  });

  it('text in a coordinate column blocks the map, naming the column, the count and the first rows', () => {
    const issues = mapDataChecks({
      rows: stores({ 2: { Lat: 'abc' }, 4: { Lat: '41.9 N' }, 6: { Lat: 'n/a' }, 8: { Lat: '?' } }),
      fields: { ...storeFields, Lat: 'text' },
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'coordinates-text',
        severity: 'blocks',
        message:
          'Lat has text where a number belongs in 4 rows: rows 2, 4, 6 and 1 more. Fix those cells in Data to place the symbols.',
        columns: ['Lat'],
        fixes: [{ kind: 'go-to-data', column: 'Lat' }],
      },
    ]);
  });

  it('text in both coordinate columns names both, and a blank row is still named as not drawn', () => {
    const issues = mapDataChecks({
      rows: stores({ 1: { Lon: 'west' }, 3: { Lat: 'abc' }, 5: { Lat: null } }),
      fields: { ...storeFields, Lat: 'text', Lon: 'text' },
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues.map(({ code, message }) => [code, message])).toEqual([
      [
        'coordinates-text',
        'Lat and Lon have text where a number belongs in 2 rows: rows 1 and 3. Fix those cells in Data to place the symbols.',
      ],
      ['coordinates-missing', '1 row has no Lat and is not drawn: row 5.'],
    ]);
  });

  it('a symbol map placed on regions does not check its blank coordinates', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Lat: null, Lon: null },
        { State: 'Ohio', Lat: 40, Lon: -83 },
      ],
      fields: { State: 'text', Lat: 'number', Lon: 'number' },
      kind: 'symbolMap',
      geography: usStates,
      match: { columns: ['State'] },
    });
    expect(issues).toEqual([]);
  });

  it('repeated rows with no column that varies are offered Sum and Average only', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Country: 'US', Rate: 1 },
        { State: 'Texas', Country: 'US', Rate: 1 },
        { State: 'Ohio', Country: 'US', Rate: 2 },
        { State: 'Ohio', Country: 'US', Rate: 2 },
      ],
      fields: { State: 'text', Country: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStates,
      measure: 'Rate',
    });
    expect(issues).toEqual([
      {
        code: 'several-rows-per-place',
        severity: 'warns',
        message: 'Each place has several rows. Combine them into one row each.',
        columns: ['State'],
        fixes: [
          { kind: 'combine-rows', summary: 'sum' },
          { kind: 'combine-rows', summary: 'mean' },
        ],
      },
    ]);
  });

  it('a symbol map matched on regions runs the place checks and not the coordinate ones', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Latitude: 95, Longitude: -100 },
        { State: 'Atlantis', Latitude: 30, Longitude: -90 },
      ],
      fields: { State: 'text', Latitude: 'number', Longitude: 'number' },
      kind: 'symbolMap',
      geography: usStates,
      match: { columns: ['State'] },
    });
    expect(issues).toEqual([
      {
        code: 'partly-matched',
        severity: 'warns',
        message: '1 of 2 places matched.',
        columns: ['State'],
        fixes: [{ kind: 'open-match-report' }],
      },
    ]);
  });

  it('a symbol map with a place column and no coordinates has no no-coordinates', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Count: 3 },
        { State: 'Ohio', Count: 5 },
      ],
      fields: { State: 'text', Count: 'number' },
      kind: 'symbolMap',
      geography: usStates,
    });
    expect(issues).toEqual([]);
  });

  it('other-geography stays quiet when neither set matches a row', () => {
    const issues = mapDataChecks({
      rows: [
        { Place: 'Narnia', Rate: 10 },
        { Place: 'Gotham', Rate: 20 },
      ],
      fields: { Place: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStates,
      others: [{ id: 'us-counties', name: 'US counties', index: usCounties.index }],
    });
    expect(issues.map(({ code }) => code)).toEqual(['no-place-column']);
  });

  it('other-geography names no set whose own place column it would not suggest', () => {
    // Half the rows are states: as many as the picker's list needs to show "None match" for US
    // states, so the notice must not recommend it either.
    const issues = mapDataChecks({
      rows: ['Texas', 'Ohio', 'Utah', 'Narnia', 'Gotham', 'Oz'].map((Place, position) => ({
        Place,
        Rate: position,
      })),
      fields: { Place: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usCounties,
      others: [{ id: 'us-states', name: 'US states', index: usStates.index }],
    });
    expect(issues.map(({ code }) => code)).toEqual(['no-place-column']);
  });

  it('a choropleth on a table of coordinates and no places points at a symbol map', () => {
    const issues = mapDataChecks({
      rows: [
        { City: 'Houston', Lat: 29.76, Lon: -95.37, Visits: 10 },
        { City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 20 },
      ],
      fields: { City: 'text', Lat: 'number', Lon: 'number', Visits: 'number' },
      kind: 'choropleth',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'no-place-column',
        severity: 'blocks',
        message:
          'This table has latitude and longitude but no column of places. A Symbol map places each row by its coordinates.',
        columns: ['Lat', 'Lon'],
        fixes: [{ kind: 'make-symbol-map' }, { kind: 'choose-columns' }],
      },
    ]);
  });

  it('a choropleth on coordinates beside a column of places offers a symbol map, not a place column', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Lat: 29.76, Lon: -95.37, Visits: 10 },
        { State: 'Ohio', Lat: 39.96, Lon: -83, Visits: 20 },
      ],
      fields: { State: 'text', Lat: 'number', Lon: 'number', Visits: 'number' },
      kind: 'choropleth',
      geography: usStates,
    });
    expect(issues).toEqual([
      {
        code: 'has-coordinates',
        severity: 'warns',
        message:
          'This table also has latitude and longitude. A Symbol map places each row by its coordinates.',
        columns: ['Lat', 'Lon'],
        fixes: [{ kind: 'make-symbol-map' }],
      },
    ]);
  });

  it('an object cell in a column scanned for places is no place, and the checks still run', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Detail: JSON.parse('{"toString": 1}'), Rate: 1 },
        { State: 'Ohio', Detail: [['Utah']], Rate: 2 },
        { State: 'Utah', Detail: 'Ohio', Rate: 3 },
      ] as DataRow[],
      fields: { State: 'text', Detail: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStates,
      measure: 'Rate',
      midpoint: 9,
    });
    expect(issues).toEqual([
      {
        code: 'midpoint-outside-data',
        severity: 'warns',
        message:
          'The midpoint 9 is above every Rate value (1 to 3). Use the median, or a midpoint in that range.',
        columns: ['Rate'],
        fixes: [{ kind: 'use-median', column: 'Rate' }],
      },
    ]);
  });

  it('object cells in the measure and beside the matched places do not throw', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Note: { toString: 1 }, Rate: { toString: 1 } },
        { State: 'Texas', Note: { toString: 2 }, Rate: '4.2%' },
        { State: 'Ohio', Note: { toString: 1 }, Rate: '3.1%' },
        { State: 'Ohio', Note: { toString: 2 }, Rate: '2.2%' },
      ] as unknown as DataRow[],
      fields: { State: 'text', Note: 'text', Rate: 'text' },
      kind: 'choropleth',
      geography: usStates,
      match: { columns: ['State'] },
      measure: 'Rate',
      midpoint: 5,
    });
    expect(issues).toEqual([
      {
        code: 'several-rows-per-place',
        severity: 'warns',
        message: 'Each place has several rows, one for each Note. Keep one Note or combine them.',
        columns: ['State', 'Note'],
        fixes: [
          { kind: 'keep-one-value', column: 'Note' },
          { kind: 'combine-rows', column: 'Note', summary: 'sum' },
          { kind: 'combine-rows', column: 'Note', summary: 'mean' },
        ],
      },
      {
        code: 'value-is-text',
        severity: 'blocks',
        message:
          'Rate is read as text, with cells like “{"toString":1}”. Read it as a number to color by it.',
        columns: ['Rate'],
        fixes: [{ kind: 'go-to-data', column: 'Rate' }],
      },
    ]);
  });
});
