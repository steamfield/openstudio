/** `suggestMatchColumns`: which column is suggested as the place column. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { LOADED_SETS, US_STATES, WORLD_COUNTRIES } from '../../test/fixtures/map-geographies';
import { newChartFromText } from '../new-chart';
import { applyOperation } from '../operations/apply';
import { mapOf } from '../spec-kind';
import { featureIndex } from './feature-index';
import { suggestMatchColumns } from './match';
import { countyGeo, objectCell, states, statesGeo } from './match.test-support';
import type { BundledGeographyId } from './types';

/**
 * The place and value columns `chartType.choose` picks for a choropleth over a pasted table, with
 * the set loaded: what `suggestMatchColumns` decides, read where an author sees it.
 */
function chosenColumns(csv: string, geography: BundledGeographyId) {
  const chosen = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type: 'choropleth', geography } },
    { now: () => 0, newId: () => 'id', geography: LOADED_SETS },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  const map = mapOf(chosen.project.spec);
  return { place: chosen.project.geography?.match?.columns, value: map?.encoding.color?.field };
}

/** Counties as `us-counties` names them, with Anchorage, whose code 02020 reads like the year 2020. */
const someCounties = countyGeo([
  { id: '01001', name: 'Autauga County', codes: ['01001'], aliases: [], parent: '01' },
  { id: '01003', name: 'Baldwin County', codes: ['01003'], aliases: [], parent: '01' },
  { id: '02020', name: 'Anchorage', codes: ['02020'], aliases: [], parent: '02' },
  { id: '13303', name: 'Washington County', codes: ['13303'], aliases: [], parent: '13' },
  { id: '41067', name: 'Washington County', codes: ['41067'], aliases: [], parent: '41' },
  { id: '48201', name: 'Harris County', codes: ['48201'], aliases: [], parent: '48' },
]);

/** The column `suggestMatchColumns` picks from a pasted table's prepared rows. */
function suggestedFor(csv: string, geo: GeoMapSpec['geo']): string[] {
  const rows = newChartFromText(csv).spec.data;
  return suggestMatchColumns(rows, csv.split('\n')[0].split(','), featureIndex(geo));
}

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

it('suggests the place column past a column of object cells', () => {
  const rows = [
    { Detail: objectCell, State: 'California' },
    { Detail: { nested: true }, State: 'Texas' },
  ];
  const index = featureIndex(statesGeo);
  expect(suggestMatchColumns(rows, ['Detail'], index)).toEqual([]);
  expect(suggestMatchColumns(rows, ['Detail', 'State'], index)).toEqual(['State']);
});

describe('suggested place column among columns that could all be places', () => {
  it('keeps a numeric FIPS column that matches every row over county names that match one', () => {
    const csv = [
      'FIPS,County,Population',
      '1001,Autauga County,58000',
      '1003,Baldwin Co.,231000',
      '48201,Harris Co.,4700000',
      '13303,Washington County,20000',
      '41067,Washington County,600000',
    ].join('\n');
    expect(suggestedFor(csv, someCounties)).toEqual(['FIPS']);
  });

  it('keeps FIPS over a Year column whose one value reads as a county code', () => {
    const csv = [
      'Year,FIPS,Population',
      '2020,1001,58000',
      '2020,1003,231000',
      '2020,48201,4700000',
      '2020,13303,20000',
      '2020,41067,600000',
    ].join('\n');
    expect(suggestedFor(csv, someCounties)).toEqual(['FIPS']);
  });

  it('matches on State, not on a ZIP code column beside it', () => {
    const csv = 'ZIP,State,Rate\n35004,Alabama,2.9\n90001,California,5.4\n30301,Georgia,3.5';
    expect(suggestedFor(csv, US_STATES.geo)).toEqual(['State']);
  });

  it('matches on Country names over numeric ISO codes that match the same rows', () => {
    const csv = [
      'ISO,Country,GDP',
      '76,Brazil,1.9',
      '124,Canada,2.1',
      '250,France,2.8',
      '276,Germany,4.1',
    ].join('\n');
    expect(suggestedFor(csv, WORLD_COUNTRIES.geo)).toEqual(['Country']);
  });
});

describe('suggested place column beside a numeric measure', () => {
  it('matches on State, not on whole-number rates that happen to be state codes', () => {
    const csv = [
      'State,Rate',
      'Alabama,6',
      'California,1',
      'Georgia,6',
      'Ohio,1',
      'Texas,1',
      'Puerto Rico,6',
      'Guam,6',
      'Narnia,0',
    ].join('\n');
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['State'], value: 'Rate' });
  });

  it('matches on a FIPS column written as numbers and colors by the rate', () => {
    const csv = 'FIPS,Rate\n1,2.9\n6,5.4\n13,3.5\n48,4.2\n39,3.9';
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Rate' });
  });

  it('keeps the FIPS column when a few whole-number rates also look like codes', () => {
    const csv = [
      'Region,FIPS,Rate',
      'South,1,1',
      'West,6,6',
      'South,13,0',
      'South,48,7',
      'Midwest,39,2',
    ].join('\n');
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Rate' });
  });

  it('matches counties on the County and State columns, never on the rate', () => {
    const csv = [
      'County,State,Rate',
      'Washington County,Oregon,1',
      'Multnomah County,Oregon,2',
      'Washington County,Georgia,3',
    ].join('\n');
    // The two Washington Counties match only under their state, so the pair beats County alone.
    expect(chosenColumns(csv, 'us-counties')).toEqual({
      place: ['County', 'State'],
      value: 'Rate',
    });
  });

  it('matches on the only numeric column when it is the only column that matches', () => {
    const csv = 'Note,FIPS\nfirst,1\nsecond,6\nthird,48';
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Note' });
  });
});
