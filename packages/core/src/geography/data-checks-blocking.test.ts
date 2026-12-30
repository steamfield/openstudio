/** `mapDataChecks`: the blocking checks, one case per row of the RFC table. */
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { mapDataChecks } from './data-checks';
import {
  geoOf,
  stateFields,
  stateRows,
  statesIndex,
  usCounties,
  usStates,
} from './data-checks.test-support';
import { featureIndex } from './feature-index';

const worldIndex = featureIndex(
  geoOf([
    { id: '124', name: 'Canada', codes: ['124', 'CA', 'CAN'] },
    { id: '484', name: 'Mexico', codes: ['484', 'MX', 'MEX'] },
    { id: '268', name: 'Georgia', codes: ['268', 'GE', 'GEO'] },
    { id: '604', name: 'Peru', codes: ['604', 'PE', 'PER'] },
    { id: '152', name: 'Chile', codes: ['152', 'CL', 'CHL'] },
    { id: '392', name: 'Japan', codes: ['392', 'JP', 'JPN'] },
    { id: '818', name: 'Egypt', codes: ['818', 'EG', 'EGY'] },
    { id: '404', name: 'Kenya', codes: ['404', 'KE', 'KEN'] },
  ]),
);

const worldCountries = { name: 'World countries', index: worldIndex, keyParts: 1 } as const;

describe('mapDataChecks', () => {
  describe('one case per row of the RFC table', () => {
    it('too-few-columns blocks a table with one column', () => {
      const issues = mapDataChecks({
        rows: dataTable([{ State: 'Texas' }, { State: 'Ohio' }]).rows,
        fields: { State: 'text' },
        kind: 'choropleth',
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

    it('no-place-column names the closest column and offers choose-columns then change-geography', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { Name: 'California', Rate: 1 },
          { Name: 'Texas', Rate: 2 },
          { Name: 'Narnia', Rate: 3 },
          { Name: 'Gotham', Rate: 4 },
          { Name: 'Atlantis', Rate: 5 },
          { Name: 'Mordor', Rate: 6 },
        ]).rows,
        fields: { Name: 'text', Rate: 'number' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'no-place-column',
          severity: 'blocks',
          message: 'No column matches US states. The closest is Name, with 2 of 6 rows matched.',
          columns: ['Name'],
          fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
        },
      ]);
    });

    it('other-geography names the set a column matches better, after no-place-column', () => {
      const issues = mapDataChecks({
        rows: stateRows('Georgia', 'Texas', 'Ohio', 'Oregon', 'Utah', 'Alabama'),
        fields: stateFields,
        kind: 'choropleth',
        geography: worldCountries,
        others: [{ id: 'us-states', name: 'US states', index: statesIndex }],
      });
      expect(issues).toEqual([
        {
          code: 'no-place-column',
          severity: 'blocks',
          message:
            'No column matches World countries. The closest is State, with 1 of 6 rows matched.',
          columns: ['State'],
          fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
        },
        {
          code: 'other-geography',
          comparedPlaces: { matched: 1, places: 6 },
          severity: 'warns',
          message:
            'State looks like US states, not World countries: 6 of 6 rows match US states and 1 matches World countries.',
          columns: ['State'],
          fixes: [{ kind: 'change-geography', geography: 'us-states' }],
        },
      ]);
    });

    it('places-in-headers blocks when three column names are places', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { Year: '2020', Texas: 1, Ohio: 2, Utah: 3 },
          { Year: '2021', Texas: 4, Ohio: 5, Utah: 6 },
        ]).rows,
        fields: { Year: 'text', Texas: 'number', Ohio: 'number', Utah: 'number' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'places-in-headers',
          severity: 'blocks',
          message:
            '3 column headers are places, like Texas and Ohio. Stack those columns to give each place a row.',
          columns: ['Texas', 'Ohio', 'Utah'],
          fixes: [{ kind: 'go-to-data', column: 'Texas' }],
        },
      ]);
    });

    it('several-rows-per-place names Year and offers keep-one-value, Sum and Average', () => {
      const issues = mapDataChecks({
        // Pasting these cells would change their types or values.
        rows: [
          { State: 'California', Year: 2020, Rate: 1 },
          { State: 'California', Year: 2021, Rate: 2 },
          { State: 'Texas', Year: 2020, Rate: 3 },
          { State: 'Texas', Year: 2021, Rate: 4 },
          { State: 'Ohio', Year: 2020, Rate: 5 },
          { State: 'Ohio', Year: 2021, Rate: 6 },
        ],
        fields: { State: 'text', Year: 'number', Rate: 'number' },
        kind: 'choropleth',
        geography: usStates,
        measure: 'Rate',
      });
      expect(issues).toEqual([
        {
          code: 'several-rows-per-place',
          severity: 'warns',
          message: 'Each place has several rows, one for each Year. Keep one Year or combine them.',
          columns: ['State', 'Year'],
          fixes: [
            { kind: 'keep-one-value', column: 'Year' },
            { kind: 'combine-rows', column: 'Year', summary: 'sum' },
            { kind: 'combine-rows', column: 'Year', summary: 'mean' },
          ],
        },
      ]);
    });

    it('county-needs-state blocks county names that repeat across states', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { County: 'Lane County', Rate: 1 },
          { County: 'Benton County', Rate: 2 },
          { County: 'Salt Lake County', Rate: 3 },
          { County: 'Wasatch County', Rate: 4 },
          { County: 'Washington County', Rate: 5 },
        ]).rows,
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

    it('county-needs-state offers only county codes when a name repeats within one state', () => {
      const maryland = { parent: '24', parentTerms: ['Maryland', 'MD', '24'] };
      const baltimore = featureIndex(
        geoOf([
          { id: '24005', name: 'Baltimore', codes: ['24005'], ...maryland },
          { id: '24510', name: 'Baltimore', codes: ['24510'], ...maryland },
          { id: '24003', name: 'Anne Arundel', codes: ['24003'], ...maryland },
        ]),
      );
      const issues = mapDataChecks({
        rows: dataTable([
          { County: 'Baltimore', Rate: 1 },
          { County: 'Anne Arundel', Rate: 2 },
        ]).rows,
        fields: { County: 'text', Rate: 'number' },
        kind: 'choropleth',
        geography: { name: 'US counties', index: baltimore, keyParts: 2 },
        match: { columns: ['County'] },
      });
      expect(issues.filter(({ code }) => code === 'county-needs-state')).toEqual([
        {
          code: 'county-needs-state',
          severity: 'blocks',
          message: '“Baltimore” matches 2 counties in one state. Use 5-digit county codes (FIPS).',
          columns: ['County'],
          fixes: [{ kind: 'choose-columns' }],
        },
      ]);
    });

    it('value-is-text on a symbol map says to read the size column as a number to size by it', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { City: 'Austin', Lat: 30.3, Lon: -97.7, Visits: '1,204' },
          { City: 'Dayton', Lat: 39.8, Lon: -84.2, Visits: '880' },
          { City: 'Provo', Lat: 40.2, Lon: -111.7, Visits: '312*' },
        ]).rows,
        fields: { City: 'text', Lat: 'number', Lon: 'number', Visits: 'text' },
        kind: 'symbolMap',
        geography: usStates,
        measure: 'Visits',
      });
      expect(issues).toEqual([
        {
          code: 'value-is-text',
          severity: 'blocks',
          message:
            'Visits is read as text, with cells like “312*”. Read it as a number to size by it.',
          columns: ['Visits'],
          fixes: [{ kind: 'go-to-data', column: 'Visits' }],
        },
      ]);
    });

    it('value-is-text blocks a value column of "4.2%" and "1,204" cells', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { State: 'California', Rate: '4.2%' },
          { State: 'Texas', Rate: '1,204' },
          { State: 'Ohio', Rate: '3.3%' },
          { State: 'Utah', Rate: 'n/a' },
        ]).rows,
        fields: { State: 'text', Rate: 'text' },
        kind: 'choropleth',
        geography: usStates,
        measure: 'Rate',
      });
      expect(issues).toEqual([
        {
          code: 'value-is-text',
          severity: 'blocks',
          message:
            'Rate is read as text, with cells like “n/a”. Read it as a number to color by it.',
          columns: ['Rate'],
          fixes: [{ kind: 'go-to-data', column: 'Rate' }],
        },
      ]);
    });

    it('no-value-column blocks a table whose only other column is a date', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { State: 'California', Day: '2020-01-01' },
          { State: 'Texas', Day: '2020-01-02' },
          { State: 'Ohio', Day: '2020-01-03' },
        ]).rows,
        fields: { State: 'text', Day: 'date' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'no-value-column',
          severity: 'blocks',
          message: 'Add a column of values to color the map by.',
          columns: [],
          fixes: [{ kind: 'go-to-data' }],
        },
      ]);
    });

    it('no-coordinates blocks a symbol map with no latitude and longitude columns', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { Name: 'Springfield', Count: 3 },
          { Name: 'Shelbyville', Count: 5 },
        ]).rows,
        fields: { Name: 'text', Count: 'number' },
        kind: 'symbolMap',
      });
      expect(issues).toEqual([
        {
          code: 'no-coordinates',
          severity: 'blocks',
          message:
            'A symbol map needs two number columns to read as latitude and longitude, or a column of places.',
          columns: [],
          fixes: [{ kind: 'choose-columns' }],
        },
      ]);
    });
  });
});
