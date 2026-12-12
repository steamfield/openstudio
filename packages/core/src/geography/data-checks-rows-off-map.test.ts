/** `mapDataChecks`: ambiguous county names, rows off the map and repeated rows. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { mapDataChecks } from './data-checks';
import { usCountiesChecked, usStatesChecked } from './data-checks.test-support';

/** Symbol map rows at `points`, a list of latitude and longitude pairs. */
const pointRows = (points: [number, number][]): DataRow[] =>
  points.map(([Latitude, Longitude], position) => ({ Latitude, Longitude, Count: position + 1 }));

const pointFields = { Latitude: 'number', Longitude: 'number', Count: 'number' } as const;

describe('mapDataChecks', () => {
  it('county names that are mostly ambiguous get county-needs-state, which explains no-place-column', () => {
    const issues = mapDataChecks({
      rows: dataTable([
        { County: 'Washington County', Rate: 10 },
        { County: 'Washington County', Rate: 20 },
        { County: 'Lane County', Rate: 30 },
      ]).rows,
      fields: { County: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usCountiesChecked,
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
      rows: dataTable([{ Name: 'Narnia', Rate: 7 }]).rows,
      fields: { Name: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStatesChecked,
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
      geography: usStatesChecked,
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
      geography: usStatesChecked,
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
});

describe('mapDataChecks', () => {
  it('repeated rows with no column that varies are offered Sum and Average only', () => {
    const issues = mapDataChecks({
      rows: dataTable([
        { State: 'Texas', Country: 'US', Rate: 1 },
        { State: 'Texas', Country: 'US', Rate: 1 },
        { State: 'Ohio', Country: 'US', Rate: 2 },
        { State: 'Ohio', Country: 'US', Rate: 2 },
      ]).rows,
      fields: { State: 'text', Country: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStatesChecked,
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
});
