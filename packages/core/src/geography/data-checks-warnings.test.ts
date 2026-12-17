/** `mapDataChecks`: the warnings, place columns, tables that trigger several issues, and inputs before a geography is picked or invalid. */
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { type MapDataCheckInput, mapDataChecks } from './data-checks';
import { stateFields, stateRows, usCounties, usStates } from './data-checks.test-support';

describe('mapDataChecks', () => {
  describe('one case per row of the RFC table', () => {
    it('coordinates-out-of-range lists the row numbers', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { Latitude: 40, Longitude: -100, Count: 1 },
          { Latitude: 35, Longitude: -90, Count: 2 },
          { Latitude: 95, Longitude: -100, Count: 3 },
          { Latitude: 30, Longitude: 200, Count: 4 },
          { Latitude: 45, Longitude: -70, Count: 5 },
          { Latitude: 91, Longitude: -120, Count: 6 },
          { Latitude: 50, Longitude: 181, Count: 7 },
        ]).rows,
        fields: { Latitude: 'number', Longitude: 'number', Count: 'number' },
        kind: 'symbolMap',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'coordinates-out-of-range',
          severity: 'warns',
          message:
            '4 rows have coordinates off the map: rows 3, 4, 6 and 7. Latitude must be within ±90 and Longitude within ±180.',
          columns: ['Latitude', 'Longitude'],
          fixes: [{ kind: 'go-to-data' }],
        },
      ]);
    });

    it('coordinates-swapped fires when most rows have latitudes over 90 and longitudes under 90', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { Latitude: -100, Longitude: 40, Count: 1 },
          { Latitude: -95, Longitude: 35, Count: 2 },
          { Latitude: -120, Longitude: 45, Count: 3 },
          { Latitude: 45, Longitude: -100, Count: 4 },
        ]).rows,
        fields: { Latitude: 'number', Longitude: 'number', Count: 'number' },
        kind: 'symbolMap',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'coordinates-swapped',
          severity: 'blocks',
          message:
            'Latitude and Longitude look swapped: 3 of 4 rows have a Latitude beyond ±90. Swap them to place the symbols.',
          columns: ['Latitude', 'Longitude'],
          fixes: [{ kind: 'swap-coordinates' }],
        },
      ]);
    });

    it('names the isolated duplicate even when another place failed to match', () => {
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texs', 'Ohio', 'Ohio', 'New York', 'Utah', 'Oregon'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        match: { columns: ['State'] },
        measure: 'Rate',
      });
      expect(issues).toEqual([
        {
          code: 'duplicate-region',
          severity: 'warns',
          message: '2 rows match Ohio. A region needs one row to show a value.',
          columns: ['State'],
          fixes: [{ kind: 'open-match-report' }],
        },
        {
          code: 'partly-matched',
          severity: 'warns',
          message: '5 of 6 places matched.',
          columns: ['State'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('names aliases instead of offering a summary by spelling even when all rows match one region', () => {
      expect(
        mapDataChecks({
          rows: stateRows('Texas', 'TX'),
          fields: stateFields,
          kind: 'choropleth',
          geography: usStates,
          match: { columns: ['State'] },
          measure: 'Rate',
        }),
      ).toEqual([
        {
          code: 'duplicate-region',
          severity: 'warns',
          message: 'Texas and TX match Texas. A region needs one row to show a value.',
          columns: ['State'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('prioritizes an alias over another repeated region in the same warning', () => {
      expect(
        mapDataChecks({
          rows: stateRows('Ohio', 'Ohio', 'Texas', 'TX', 'California'),
          fields: stateFields,
          kind: 'choropleth',
          geography: usStates,
          match: { columns: ['State'] },
          measure: 'Rate',
        }),
      ).toEqual([
        {
          code: 'duplicate-region',
          severity: 'warns',
          message:
            'Texas and TX match Texas. 1 other region also has several rows. A region needs one row to show a value.',
          columns: ['State'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('offers aggregation without saying every place repeats when only most do', () => {
      expect(
        mapDataChecks({
          rows: stateRows('Ohio', 'Ohio', 'Texas', 'Texas', 'California'),
          fields: stateFields,
          kind: 'choropleth',
          geography: usStates,
          match: { columns: ['State'] },
          measure: 'Rate',
        }),
      ).toEqual([
        {
          code: 'several-rows-per-place',
          severity: 'warns',
          message: 'Most places have several rows. Combine them into one row each.',
          columns: ['State'],
          fixes: [
            { kind: 'combine-rows', summary: 'sum' },
            { kind: 'combine-rows', summary: 'mean' },
          ],
        },
      ]);
    });

    it('partly-matched warns with the count of places matched and opens the match report', () => {
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texas', 'Ohio', 'Atlantis', 'Mordor'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        match: { columns: ['State'] },
      });
      expect(issues).toEqual([
        {
          code: 'partly-matched',
          severity: 'warns',
          message: '3 of 5 places matched.',
          columns: ['State'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('partly-matched groups the digits of thousands of places', () => {
      // A county table pasted onto states by mistake: 3,000 places and three of them states.
      const counties = Array.from({ length: 2997 }, (_, position) => `County ${position + 1}`);
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texas', 'Ohio', ...counties),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        match: { columns: ['State'] },
      });
      expect(issues).toEqual([
        {
          code: 'partly-matched',
          severity: 'warns',
          message: '3 of 3,000 places matched.',
          columns: ['State'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('midpoint-outside-data warns for a midpoint above every value and offers the median', () => {
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texas', 'Ohio', 'Utah', 'Oregon'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        measure: 'Rate',
        midpoint: 8,
      });
      expect(issues).toEqual([
        {
          code: 'midpoint-outside-data',
          severity: 'warns',
          message:
            'The midpoint 8 is above every Rate value (1 to 5). Use the median, or a midpoint in that range.',
          columns: ['Rate'],
          fixes: [{ kind: 'use-median', column: 'Rate' }],
        },
      ]);
    });

    it('midpoint-outside-data says below for a midpoint under every value', () => {
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texas', 'Ohio', 'Utah', 'Oregon'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        measure: 'Rate',
        midpoint: 0.5,
      });
      expect(issues).toEqual([
        {
          code: 'midpoint-outside-data',
          severity: 'warns',
          message:
            'The midpoint 0.5 is below every Rate value (1 to 5). Use the median, or a midpoint in that range.',
          columns: ['Rate'],
          fixes: [{ kind: 'use-median', column: 'Rate' }],
        },
      ]);
    });
  });
});

describe('mapDataChecks', () => {
  describe('place columns', () => {
    it('finds a column of five-digit numbers that match county FIPS codes, whatever its field type', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { FIPS: 41039, Rate: 1 },
          { FIPS: 41003, Rate: 2 },
          { FIPS: 41067, Rate: 3 },
          { FIPS: 49035, Rate: 4 },
          { FIPS: 49053, Rate: 5 },
        ]).rows,
        fields: { FIPS: 'number', Rate: 'number' },
        kind: 'choropleth',
        geography: usCounties,
        measure: 'Rate',
      });
      expect(issues).toEqual([]);
    });

    it('a county column with a state column to match on has no county-needs-state', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { County: 'Washington County', State: 'Utah', Rate: 1 },
          { County: 'Lane County', State: 'Oregon', Rate: 2 },
          { County: 'Benton County', State: 'Oregon', Rate: 3 },
        ]).rows,
        fields: { County: 'text', State: 'text', Rate: 'number' },
        kind: 'choropleth',
        geography: usCounties,
        match: { columns: ['County', 'State'] },
        measure: 'Rate',
      });
      expect(issues).toEqual([]);
    });
  });
});

describe('mapDataChecks', () => {
  describe('a table that triggers nothing and several issues', () => {
    it('returns [] for a clean table', () => {
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texas', 'Ohio', 'Utah'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        match: { columns: ['State'] },
        measure: 'Rate',
        midpoint: 2,
      });
      expect(issues).toEqual([]);
    });

    it('returns several issues in the order of the RFC table', () => {
      const issues = mapDataChecks({
        // Pasting these cells would change their types or values.
        rows: [
          { State: 'California', Year: 2020, Rate: '4.2%' },
          { State: 'California', Year: 2021, Rate: '4.5%' },
          { State: 'Texas', Year: 2020, Rate: '3.1%' },
          { State: 'Texas', Year: 2021, Rate: '3.3%' },
          { State: 'Atlantis', Year: 2020, Rate: '1.0%' },
          { State: 'Atlantis', Year: 2021, Rate: '2.0%' },
        ],
        fields: { State: 'text', Year: 'number', Rate: 'text' },
        kind: 'choropleth',
        geography: usStates,
        match: { columns: ['State'] },
        measure: 'Rate',
      });
      expect(issues.map(({ code }) => code)).toEqual([
        'several-rows-per-place',
        'value-is-text',
        'partly-matched',
      ]);
      expect(issues.map(({ severity }) => severity)).toEqual(['warns', 'blocks', 'warns']);
    });
  });
});

describe('mapDataChecks', () => {
  describe('before the geography is picked', () => {
    it('no-value-column runs on a table of dates', () => {
      const issues = mapDataChecks({
        rows: dataTable([{ Start: '2020-01-01', End: '2020-02-01' }]).rows,
        fields: { Start: 'date', End: 'date' },
        kind: 'choropleth',
      });
      expect(issues.map(({ code }) => code)).toEqual(['no-value-column']);
    });

    it('no-coordinates runs on a symbol map without latitude and longitude', () => {
      const issues = mapDataChecks({
        rows: dataTable([{ Name: 'Springfield', Count: 3 }]).rows,
        fields: { Name: 'text', Count: 'number' },
        kind: 'symbolMap',
      });
      expect(issues.map(({ code }) => code)).toEqual(['no-coordinates']);
    });

    it('runs no check that needs the geography or the match', () => {
      const text = mapDataChecks({
        // Pasting these cells would change their types or values.
        rows: [
          { State: 'California', Year: 2020, Rate: '4.2%' },
          { State: 'California', Year: 2021, Rate: '4.5%' },
        ],
        fields: { State: 'text', Year: 'number', Rate: 'text' },
        kind: 'choropleth',
        measure: 'Rate',
        midpoint: 8,
      });
      const coordinates = mapDataChecks({
        rows: dataTable([{ Latitude: 95, Longitude: -100, Count: 1 }]).rows,
        fields: { Latitude: 'number', Longitude: 'number', Count: 'number' },
        kind: 'symbolMap',
      });
      expect(text).toEqual([]);
      expect(coordinates).toEqual([]);
    });
  });
});

describe('mapDataChecks', () => {
  describe('invalid inputs never throw', () => {
    const noThrow = (input: MapDataCheckInput) => mapDataChecks(input);

    it('no rows in a two-column table give too-few-columns saying the table has no rows', () => {
      const issues = noThrow({
        rows: [],
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'too-few-columns',
          severity: 'blocks',
          message: 'This table has no rows. A map needs a row for each place and its value.',
          columns: [],
          fixes: [{ kind: 'go-to-data' }],
        },
      ]);
    });

    it('no rows and one column give only too-few-columns, asking for columns', () => {
      const issues = noThrow({
        rows: [],
        fields: { State: 'text' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'too-few-columns',
          severity: 'blocks',
          message: 'A map needs a column of places and a column of values.',
          columns: [],
          fixes: [{ kind: 'go-to-data' }],
        },
      ]);
    });

    it('a missing match column reports every unnamed row without inventing a place', () => {
      const issues = noThrow({
        rows: stateRows('California', 'Texas', 'Ohio', 'Utah'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        match: { columns: ['Country'] },
      });
      expect(issues).toEqual([
        {
          code: 'partly-matched',
          severity: 'warns',
          message: '4 rows with no place.',
          columns: ['Country'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('rows whose every place is empty report that no column matches, naming none', () => {
      const issues = noThrow({
        // Pasting these cells would change their types or values.
        rows: [
          { State: '', Rate: 1 },
          { State: '', Rate: 2 },
          { State: '', Rate: 3 },
        ],
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'no-place-column',
          severity: 'blocks',
          message:
            'No column matches US states. Choose the column with your places, or another map.',
          columns: [],
          fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
        },
      ]);
    });
  });
});
