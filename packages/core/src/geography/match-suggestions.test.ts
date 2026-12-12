/** `suggestMatchColumns`: which column is suggested as the place column. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { LOADED_SETS, US_STATES, WORLD_COUNTRIES } from '../../test/fixtures/map-geographies';
import { dataTable } from '../../test/generate/tables-custom';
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
    const rows = dataTable([
      { Label: 'Texas', Short: 'TX', Note: 'x', Rate: 1 },
      { Label: 'California', Short: 'CA', Note: 'y', Rate: 2 },
      { Label: 'Georgia', Short: 'GA', Note: 'z', Rate: 3 },
      { Label: 'Atlantis', Short: 'NY', Note: 'w', Rate: 4 },
    ]).rows;
    expect(suggestMatchColumns(rows, ['Note', 'Rate', 'Short', 'Label'], states())).toEqual([
      'Short',
    ]);
    expect(suggestMatchColumns(rows, ['Note', 'Rate', 'Label'], states())).toEqual(['Label']);
  });

  it('prefers a text column over a number column on a tie', () => {
    const rows = dataTable([
      { Number: 6, Letters: 'CA' },
      { Number: 48, Letters: 'TX' },
      { Number: 13, Letters: 'GA' },
    ]).rows;
    expect(suggestMatchColumns(rows, ['Number', 'Letters'], states())).toEqual(['Letters']);
  });

  it('returns no column when none matches more than half its rows', () => {
    const rows = dataTable([
      { Place: 'Texas', Other: 'Nowhere' },
      { Place: 'California', Other: 'Nothing' },
      { Place: 'Atlantis', Other: 'Narnia' },
      { Place: 'Narnia', Other: 'Texas' },
    ]).rows;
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
    const csv = dataTable([
      { FIPS: '1001', County: 'Autauga County', Population: '58000' },
      { FIPS: '1003', County: 'Baldwin Co.', Population: '231000' },
      { FIPS: '48201', County: 'Harris Co.', Population: '4700000' },
      { FIPS: '13303', County: 'Washington County', Population: '20000' },
      { FIPS: '41067', County: 'Washington County', Population: '600000' },
    ]).csv;
    expect(suggestedFor(csv, someCounties)).toEqual(['FIPS']);
  });

  it('keeps FIPS over a Year column whose one value reads as a county code', () => {
    const csv = dataTable([
      { Year: '2020', FIPS: '1001', Population: '58000' },
      { Year: '2020', FIPS: '1003', Population: '231000' },
      { Year: '2020', FIPS: '48201', Population: '4700000' },
      { Year: '2020', FIPS: '13303', Population: '20000' },
      { Year: '2020', FIPS: '41067', Population: '600000' },
    ]).csv;
    expect(suggestedFor(csv, someCounties)).toEqual(['FIPS']);
  });

  it('matches on State, not on a ZIP code column beside it', () => {
    const csv = dataTable([
      { ZIP: '35004', State: 'Alabama', Rate: '2.9' },
      { ZIP: '90001', State: 'California', Rate: '5.4' },
      { ZIP: '30301', State: 'Georgia', Rate: '3.5' },
    ]).csv;
    expect(suggestedFor(csv, US_STATES.geo)).toEqual(['State']);
  });

  it('matches on Country names over numeric ISO codes that match the same rows', () => {
    const csv = dataTable([
      { ISO: '76', Country: 'Brazil', GDP: '1.9' },
      { ISO: '124', Country: 'Canada', GDP: '2.1' },
      { ISO: '250', Country: 'France', GDP: '2.8' },
      { ISO: '276', Country: 'Germany', GDP: '4.1' },
    ]).csv;
    expect(suggestedFor(csv, WORLD_COUNTRIES.geo)).toEqual(['Country']);
  });
});

describe('suggested place column beside a numeric measure', () => {
  it('matches on State, not on whole-number rates that happen to be state codes', () => {
    const csv = dataTable([
      { State: 'Alabama', Rate: '6' },
      { State: 'California', Rate: '1' },
      { State: 'Georgia', Rate: '6' },
      { State: 'Ohio', Rate: '1' },
      { State: 'Texas', Rate: '1' },
      { State: 'Puerto Rico', Rate: '6' },
      { State: 'Guam', Rate: '6' },
      { State: 'Narnia', Rate: '0' },
    ]).csv;
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['State'], value: 'Rate' });
  });

  it('matches on a FIPS column written as numbers and colors by the rate', () => {
    const csv = dataTable([
      { FIPS: '1', Rate: '2.9' },
      { FIPS: '6', Rate: '5.4' },
      { FIPS: '13', Rate: '3.5' },
      { FIPS: '48', Rate: '4.2' },
      { FIPS: '39', Rate: '3.9' },
    ]).csv;
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Rate' });
  });

  it('keeps the FIPS column when a few whole-number rates also look like codes', () => {
    const csv = dataTable([
      { Region: 'South', FIPS: '1', Rate: '1' },
      { Region: 'West', FIPS: '6', Rate: '6' },
      { Region: 'South', FIPS: '13', Rate: '0' },
      { Region: 'South', FIPS: '48', Rate: '7' },
      { Region: 'Midwest', FIPS: '39', Rate: '2' },
    ]).csv;
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Rate' });
  });

  it('matches counties on the County and State columns, never on the rate', () => {
    const csv = dataTable([
      { County: 'Washington County', State: 'Oregon', Rate: '1' },
      { County: 'Multnomah County', State: 'Oregon', Rate: '2' },
      { County: 'Washington County', State: 'Georgia', Rate: '3' },
    ]).csv;
    // The two Washington Counties match only under their state, so the pair beats County alone.
    expect(chosenColumns(csv, 'us-counties')).toEqual({
      place: ['County', 'State'],
      value: 'Rate',
    });
  });

  it('matches on the only numeric column when it is the only column that matches', () => {
    const csv = dataTable([
      { Note: 'first', FIPS: '1' },
      { Note: 'second', FIPS: '6' },
      { Note: 'third', FIPS: '48' },
    ]).csv;
    expect(chosenColumns(csv, 'us-states')).toEqual({ place: ['FIPS'], value: 'Note' });
  });
});
