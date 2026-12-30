/** `mapDataChecks`: near misses that must not fire a check. */
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { mapDataChecks } from './data-checks';
import { geoOf, stateFields, stateRows, usStates } from './data-checks.test-support';
import { featureIndex } from './feature-index';

/** A set whose features are named `names`, with ids 1, 2, 3 and so on. */
const setNamed = (names: string[]) =>
  featureIndex(geoOf(names.map((name, position) => ({ id: String(position + 1), name }))));

describe('mapDataChecks', () => {
  describe('near misses', () => {
    it('places-in-headers needs three matching headers, not two', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { State: 'Utah', Texas: 1, Ohio: 2 },
          { State: 'Oregon', Texas: 3, Ohio: 4 },
        ]).rows,
        fields: { State: 'text', Texas: 'number', Ohio: 'number' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([]);
    });

    it('when exactly half of the regions repeat the warning names them instead of suggesting a table-wide fix', () => {
      const issues = mapDataChecks({
        // Pasting these cells would change their types or values.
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
      expect(issues).toEqual([
        {
          code: 'duplicate-region',
          severity: 'warns',
          message:
            'California and Texas each match several rows. A region needs one row to show a value.',
          columns: ['State'],
          fixes: [{ kind: 'open-match-report' }],
        },
      ]);
    });

    it('allows several symbols in each region even when they use different spellings', () => {
      expect(
        mapDataChecks({
          rows: stateRows('Texas', 'TX', 'Ohio', 'Ohio'),
          fields: stateFields,
          kind: 'symbolMap',
          geography: usStates,
          match: { columns: ['State'] },
          measure: 'Rate',
        }),
      ).toEqual([]);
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
          comparedPlaces: { matched: 2, places: 6 },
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
          comparedPlaces: { matched: 1, places: 6 },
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
        rows: dataTable([
          { State: 'California', Party: 'Red' },
          { State: 'Texas', Party: 'Blue' },
          { State: 'Ohio', Party: 'Red' },
          { State: 'Utah', Party: 'Green' },
        ]).rows,
        fields: { State: 'text', Party: 'text' },
        kind: 'choropleth',
        geography: usStates,
        measure: 'Party',
      });
      expect(issues).toEqual([]);
    });

    it('value-is-text stays quiet when fewer than half the cells parse as numbers', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { State: 'California', Tag: '4.2%' },
          { State: 'Texas', Tag: 'Red' },
          { State: 'Ohio', Tag: 'Blue' },
          { State: 'Utah', Tag: 'Green' },
        ]).rows,
        fields: { State: 'text', Tag: 'text' },
        kind: 'choropleth',
        geography: usStates,
        measure: 'Tag',
      });
      expect(issues).toEqual([]);
    });

    it('no-value-column stays quiet when a text category sits beside the place column', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { State: 'California', Party: 'Red' },
          { State: 'Texas', Party: 'Blue' },
          { State: 'Ohio', Party: 'Red' },
        ]).rows,
        fields: { State: 'text', Party: 'text' },
        kind: 'choropleth',
        geography: usStates,
      });
      expect(issues).toEqual([]);
    });

    it('coordinates-out-of-range, not swapped, when a minority of rows look swapped', () => {
      const issues = mapDataChecks({
        rows: dataTable([
          { Latitude: 40, Longitude: -100, Count: 1 },
          { Latitude: 95, Longitude: 40, Count: 2 },
          { Latitude: 35, Longitude: -90, Count: 3 },
          { Latitude: 120, Longitude: -30, Count: 4 },
          { Latitude: 45, Longitude: -70, Count: 5 },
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
});
