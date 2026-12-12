/** `mapDataChecks`: blank and text coordinates, symbol maps placed on regions and choropleths on coordinates. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { mapDataChecks } from './data-checks';
import { usStatesChecked } from './data-checks.test-support';

describe('mapDataChecks', () => {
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
      geography: usStatesChecked,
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
      geography: usStatesChecked,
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
      geography: usStatesChecked,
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
      geography: usStatesChecked,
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
      geography: usStatesChecked,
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
      geography: usStatesChecked,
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
      rows: dataTable([
        { State: 'Texas', Lat: null, Lon: null },
        { State: 'Ohio', Lat: 40, Lon: -83 },
      ]).rows,
      fields: { State: 'text', Lat: 'number', Lon: 'number' },
      kind: 'symbolMap',
      geography: usStatesChecked,
      match: { columns: ['State'] },
    });
    expect(issues).toEqual([]);
  });
});

describe('mapDataChecks', () => {
  it('a symbol map matched on regions runs the place checks and not the coordinate ones', () => {
    const issues = mapDataChecks({
      rows: dataTable([
        { State: 'Texas', Latitude: 95, Longitude: -100 },
        { State: 'Atlantis', Latitude: 30, Longitude: -90 },
      ]).rows,
      fields: { State: 'text', Latitude: 'number', Longitude: 'number' },
      kind: 'symbolMap',
      geography: usStatesChecked,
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
});

describe('mapDataChecks', () => {
  it('a symbol map with a place column and no coordinates has no no-coordinates', () => {
    const issues = mapDataChecks({
      rows: dataTable([
        { State: 'Texas', Count: 3 },
        { State: 'Ohio', Count: 5 },
      ]).rows,
      fields: { State: 'text', Count: 'number' },
      kind: 'symbolMap',
      geography: usStatesChecked,
    });
    expect(issues).toEqual([]);
  });
});

describe('mapDataChecks', () => {
  it('a choropleth on a table of coordinates and no places points at a symbol map', () => {
    const issues = mapDataChecks({
      rows: dataTable([
        { City: 'Houston', Lat: 29.76, Lon: -95.37, Visits: 10 },
        { City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 20 },
      ]).rows,
      fields: { City: 'text', Lat: 'number', Lon: 'number', Visits: 'number' },
      kind: 'choropleth',
      geography: usStatesChecked,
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
});

describe('mapDataChecks', () => {
  it('a choropleth on coordinates beside a column of places offers a symbol map, not a place column', () => {
    const issues = mapDataChecks({
      rows: dataTable([
        { State: 'Texas', Lat: 29.76, Lon: -95.37, Visits: 10 },
        { State: 'Ohio', Lat: 39.96, Lon: -83, Visits: 20 },
      ]).rows,
      fields: { State: 'text', Lat: 'number', Lon: 'number', Visits: 'number' },
      kind: 'choropleth',
      geography: usStatesChecked,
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
});
