import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { type MapDataCheckInput, mapDataChecks } from './data-checks';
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

/** A set whose features are named `names`, with ids 1, 2, 3 and so on. */
const setNamed = (names: string[]) =>
  featureIndex(geoOf(names.map((name, position) => ({ id: String(position + 1), name }))));

const statesIndex = featureIndex(
  geoOf([
    { id: '06', name: 'California', codes: ['06', 'CA'] },
    { id: '48', name: 'Texas', codes: ['48', 'TX'] },
    { id: '13', name: 'Georgia', codes: ['13', 'GA'] },
    { id: '36', name: 'New York', codes: ['36', 'NY'] },
    { id: '01', name: 'Alabama', codes: ['01', 'AL'] },
    { id: '39', name: 'Ohio', codes: ['39', 'OH'] },
    { id: '41', name: 'Oregon', codes: ['41', 'OR'] },
    { id: '49', name: 'Utah', codes: ['49', 'UT'] },
  ]),
);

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

const oregon = { parent: '41', parentTerms: ['Oregon', 'OR', '41'] };
const utah = { parent: '49', parentTerms: ['Utah', 'UT', '49'] };
const countiesIndex = featureIndex(
  geoOf([
    { id: '41039', name: 'Lane County', codes: ['41039'], ...oregon },
    { id: '41003', name: 'Benton County', codes: ['41003'], ...oregon },
    { id: '41067', name: 'Washington County', codes: ['41067'], ...oregon },
    { id: '49035', name: 'Salt Lake County', codes: ['49035'], ...utah },
    { id: '49051', name: 'Wasatch County', codes: ['49051'], ...utah },
    { id: '49053', name: 'Washington County', codes: ['49053'], ...utah },
  ]),
);

const usStates = { name: 'US states', index: statesIndex, keyParts: 1 } as const;
const usCounties = { name: 'US counties', index: countiesIndex, keyParts: 2 } as const;
const worldCountries = { name: 'World countries', index: worldIndex, keyParts: 1 } as const;

/** Rows of `State` and `Rate` for the named states, with rates 1, 2, 3 and so on. */
const stateRows = (...states: string[]): DataRow[] =>
  states.map((State, position) => ({ State, Rate: position + 1 }));
const stateFields = { State: 'text', Rate: 'number' } as const;

describe('mapDataChecks', () => {
  describe('one case per row of the RFC table', () => {
    it('too-few-columns blocks a table with one column', () => {
      const issues = mapDataChecks({
        rows: [{ State: 'Texas' }, { State: 'Ohio' }],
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
        rows: [
          { Name: 'California', Rate: 1 },
          { Name: 'Texas', Rate: 2 },
          { Name: 'Narnia', Rate: 3 },
          { Name: 'Gotham', Rate: 4 },
          { Name: 'Atlantis', Rate: 5 },
          { Name: 'Mordor', Rate: 6 },
        ],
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
        rows: [
          { Year: '2020', Texas: 1, Ohio: 2, Utah: 3 },
          { Year: '2021', Texas: 4, Ohio: 5, Utah: 6 },
        ],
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
        rows: [
          { County: 'Lane County', Rate: 1 },
          { County: 'Benton County', Rate: 2 },
          { County: 'Salt Lake County', Rate: 3 },
          { County: 'Wasatch County', Rate: 4 },
          { County: 'Washington County', Rate: 5 },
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
        rows: [
          { County: 'Baltimore', Rate: 1 },
          { County: 'Anne Arundel', Rate: 2 },
        ],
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
        rows: [
          { City: 'Austin', Lat: 30.3, Lon: -97.7, Visits: '1,204' },
          { City: 'Dayton', Lat: 39.8, Lon: -84.2, Visits: '880' },
          { City: 'Provo', Lat: 40.2, Lon: -111.7, Visits: '312*' },
        ],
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
        rows: [
          { State: 'California', Rate: '4.2%' },
          { State: 'Texas', Rate: '1,204' },
          { State: 'Ohio', Rate: '3.3%' },
          { State: 'Utah', Rate: 'n/a' },
        ],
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
        rows: [
          { State: 'California', Day: '2020-01-01' },
          { State: 'Texas', Day: '2020-01-02' },
          { State: 'Ohio', Day: '2020-01-03' },
        ],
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
        rows: [
          { Name: 'Springfield', Count: 3 },
          { Name: 'Shelbyville', Count: 5 },
        ],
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

    it('coordinates-out-of-range lists the row numbers', () => {
      const issues = mapDataChecks({
        rows: [
          { Latitude: 40, Longitude: -100, Count: 1 },
          { Latitude: 35, Longitude: -90, Count: 2 },
          { Latitude: 95, Longitude: -100, Count: 3 },
          { Latitude: 30, Longitude: 200, Count: 4 },
          { Latitude: 45, Longitude: -70, Count: 5 },
          { Latitude: 91, Longitude: -120, Count: 6 },
          { Latitude: 50, Longitude: 181, Count: 7 },
        ],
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
        rows: [
          { Latitude: -100, Longitude: 40, Count: 1 },
          { Latitude: -95, Longitude: 35, Count: 2 },
          { Latitude: -120, Longitude: 45, Count: 3 },
          { Latitude: 45, Longitude: -100, Count: 4 },
        ],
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

  describe('place columns', () => {
    it('finds a column of five-digit numbers that match county FIPS codes, whatever its field type', () => {
      const issues = mapDataChecks({
        rows: [
          { FIPS: 41039, Rate: 1 },
          { FIPS: 41003, Rate: 2 },
          { FIPS: 41067, Rate: 3 },
          { FIPS: 49035, Rate: 4 },
          { FIPS: 49053, Rate: 5 },
        ],
        fields: { FIPS: 'number', Rate: 'number' },
        kind: 'choropleth',
        geography: usCounties,
        measure: 'Rate',
      });
      expect(issues).toEqual([]);
    });

    it('a county column with a state column to match on has no county-needs-state', () => {
      const issues = mapDataChecks({
        rows: [
          { County: 'Washington County', State: 'Utah', Rate: 1 },
          { County: 'Lane County', State: 'Oregon', Rate: 2 },
          { County: 'Benton County', State: 'Oregon', Rate: 3 },
        ],
        fields: { County: 'text', State: 'text', Rate: 'number' },
        kind: 'choropleth',
        geography: usCounties,
        match: { columns: ['County', 'State'] },
        measure: 'Rate',
      });
      expect(issues).toEqual([]);
    });
  });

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

  describe('near misses', () => {
    it('places-in-headers needs three matching headers, not two', () => {
      const issues = mapDataChecks({
        rows: [
          { State: 'Utah', Texas: 1, Ohio: 2 },
          { State: 'Oregon', Texas: 3, Ohio: 4 },
        ],
        fields: { State: 'text', Texas: 'number', Ohio: 'number' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([]);
    });

    it('several-rows-per-place needs more than half the matched places to repeat', () => {
      const issues = mapDataChecks({
        rows: [
          { State: 'California', Year: 2020, Rate: 1 },
          { State: 'California', Year: 2021, Rate: 2 },
          { State: 'Texas', Year: 2020, Rate: 3 },
          { State: 'Texas', Year: 2021, Rate: 4 },
          { State: 'Ohio', Year: 2020, Rate: 5 },
          { State: 'Utah', Year: 2020, Rate: 6 },
        ],
        fields: { State: 'text', Year: 'number', Rate: 'number' },
        kind: 'choropleth',
        geography: usStates,
        measure: 'Rate',
      });
      expect(issues).toEqual([]);
    });

    const sixPlaces = ['A', 'B', 'C', 'D', 'E', 'F'].map((Place, position) => ({
      Place,
      Rate: position,
    }));
    const placeFields = { Place: 'text', Rate: 'number' } as const;
    const chosen = { name: 'Chosen set', index: setNamed(['A', 'B']), keyParts: 1 } as const;
    const noPlaceColumn = {
      code: 'no-place-column',
      severity: 'blocks',
      message: 'No column matches Chosen set. The closest is Place, with 2 of 6 rows matched.',
      columns: ['Place'],
      fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
    };
    const check = (otherNames: string[]) =>
      mapDataChecks({
        rows: sixPlaces,
        fields: placeFields,
        kind: 'choropleth',
        geography: chosen,
        others: [{ id: 'us-states', name: 'Other set', index: setNamed(otherNames) }],
      });

    it('other-geography stays quiet when another set ties the chosen one', () => {
      expect(check(['A', 'B'])).toEqual([noPlaceColumn]);
    });

    it('other-geography stays quiet when another set matches fewer than twice as many rows', () => {
      expect(check(['A', 'B', 'C'])).toEqual([noPlaceColumn]);
    });

    it('other-geography fires when another set matches exactly twice as many rows', () => {
      expect(check(['A', 'B', 'C', 'D'])).toEqual([
        noPlaceColumn,
        {
          code: 'other-geography',
          severity: 'warns',
          message:
            'Place looks like Other set, not Chosen set: 4 of 6 rows match Other set and 2 match Chosen set.',
          columns: ['Place'],
          fixes: [{ kind: 'change-geography', geography: 'us-states' }],
        },
      ]);
    });

    const checkAgainstOne = (otherNames: string[]) =>
      mapDataChecks({
        rows: sixPlaces,
        fields: placeFields,
        kind: 'choropleth',
        geography: { ...chosen, index: setNamed(['A']) },
        others: [{ id: 'us-states', name: 'Other set', index: setNamed(otherNames) }],
      }).filter(({ code }) => code === 'other-geography');

    it('other-geography stays quiet when another set matches under half the rows, however few the chosen one matches', () => {
      expect(checkAgainstOne(['B', 'C'])).toEqual([]);
    });

    it('other-geography fires when another set matches more than half the rows and twice the chosen one', () => {
      expect(checkAgainstOne(['A', 'B', 'C', 'D'])).toEqual([
        {
          code: 'other-geography',
          severity: 'warns',
          message:
            'Place looks like Other set, not Chosen set: 4 of 6 rows match Other set and 1 matches Chosen set.',
          columns: ['Place'],
          fixes: [{ kind: 'change-geography', geography: 'us-states' }],
        },
      ]);
    });

    it('value-is-text stays quiet for a column of categories', () => {
      const issues = mapDataChecks({
        rows: [
          { State: 'California', Party: 'Red' },
          { State: 'Texas', Party: 'Blue' },
          { State: 'Ohio', Party: 'Red' },
          { State: 'Utah', Party: 'Green' },
        ],
        fields: { State: 'text', Party: 'text' },
        kind: 'choropleth',
        geography: usStates,
        measure: 'Party',
      });
      expect(issues).toEqual([]);
    });

    it('value-is-text stays quiet when fewer than half the cells parse as numbers', () => {
      const issues = mapDataChecks({
        rows: [
          { State: 'California', Tag: '4.2%' },
          { State: 'Texas', Tag: 'Red' },
          { State: 'Ohio', Tag: 'Blue' },
          { State: 'Utah', Tag: 'Green' },
        ],
        fields: { State: 'text', Tag: 'text' },
        kind: 'choropleth',
        geography: usStates,
        measure: 'Tag',
      });
      expect(issues).toEqual([]);
    });

    it('no-value-column stays quiet when a text category sits beside the place column', () => {
      const issues = mapDataChecks({
        rows: [
          { State: 'California', Party: 'Red' },
          { State: 'Texas', Party: 'Blue' },
          { State: 'Ohio', Party: 'Red' },
        ],
        fields: { State: 'text', Party: 'text' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([]);
    });

    it('coordinates-out-of-range, not swapped, when a minority of rows look swapped', () => {
      const issues = mapDataChecks({
        rows: [
          { Latitude: 40, Longitude: -100, Count: 1 },
          { Latitude: 95, Longitude: 40, Count: 2 },
          { Latitude: 35, Longitude: -90, Count: 3 },
          { Latitude: 120, Longitude: -30, Count: 4 },
          { Latitude: 45, Longitude: -70, Count: 5 },
        ],
        fields: { Latitude: 'number', Longitude: 'number', Count: 'number' },
        kind: 'symbolMap',
        geography: usStates,
      });
      expect(issues).toEqual([
        {
          code: 'coordinates-out-of-range',
          severity: 'warns',
          message:
            '2 rows have coordinates off the map: rows 2 and 4. Latitude must be within ±90 and Longitude within ±180.',
          columns: ['Latitude', 'Longitude'],
          fixes: [{ kind: 'go-to-data' }],
        },
      ]);
    });

    it('partly-matched leaves out places the author ignored', () => {
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texas', 'Ohio', 'Atlantis'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        match: { columns: ['State'], ignore: ['Atlantis'] },
      });
      expect(issues).toEqual([]);
    });

    it('midpoint-outside-data stays quiet for a midpoint equal to the largest value', () => {
      const issues = mapDataChecks({
        rows: stateRows('California', 'Texas', 'Ohio', 'Utah', 'Oregon'),
        fields: stateFields,
        kind: 'choropleth',
        geography: usStates,
        measure: 'Rate',
        midpoint: 5,
      });
      expect(issues).toEqual([]);
    });
  });

  describe('before the geography is picked', () => {
    it('no-value-column runs on a table of dates', () => {
      const issues = mapDataChecks({
        rows: [{ Start: '2020-01-01', End: '2020-02-01' }],
        fields: { Start: 'date', End: 'date' },
        kind: 'choropleth',
      });
      expect(issues.map(({ code }) => code)).toEqual(['no-value-column']);
    });

    it('no-coordinates runs on a symbol map without latitude and longitude', () => {
      const issues = mapDataChecks({
        rows: [{ Name: 'Springfield', Count: 3 }],
        fields: { Name: 'text', Count: 'number' },
        kind: 'symbolMap',
      });
      expect(issues.map(({ code }) => code)).toEqual(['no-coordinates']);
    });

    it('runs no check that needs the geography or the match', () => {
      const text = mapDataChecks({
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
        rows: [{ Latitude: 95, Longitude: -100, Count: 1 }],
        fields: { Latitude: 'number', Longitude: 'number', Count: 'number' },
        kind: 'symbolMap',
      });
      expect(text).toEqual([]);
      expect(coordinates).toEqual([]);
    });
  });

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

    it('a match naming a column the table lacks reports no place matched', () => {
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
          message: '0 of 1 place matched.',
          columns: ['Country'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('rows whose every place is empty report that no column matches, naming none', () => {
      const issues = noThrow({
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
