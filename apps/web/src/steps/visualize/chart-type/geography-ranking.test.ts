/** Which tables suit a map, read from the real place names. */

import type { FieldTypes } from '@openstudio/core/geography/data-checks';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { beforeAll, expect, it } from 'vitest';
import { loadPickerSets, type PickerSet, suitsMap } from './geography-ranking';

let sets: PickerSet[];
beforeAll(async () => {
  sets = await loadPickerSets();
});

const FIVE_STATES = ['Alabama', 'Alaska', 'Arizona', 'Ohio', 'Texas'];
const rates = (places: string[]) =>
  dataTable(places.map((State, index) => ({ State, Rate: 3 + index / 10 }))).rows;
const FIELDS: FieldTypes = { State: 'text', Rate: 'number' };

it.each([
  ['five states with one value each', FIVE_STATES, true],
  ['four states', FIVE_STATES.slice(1), false],
  ['five countries', ['Brazil', 'India', 'China', 'Nigeria', 'Germany'], true],
  ['four known places in five', [...FIVE_STATES, 'Gotham'], true],
  ['a table where most places are not on any map', [...FIVE_STATES, 'Acme', 'Globex'], false],
  ['companies', ['Acme', 'Globex', 'Initech', 'Umbrella', 'Hooli'], false],
  ['several rows per state', [...FIVE_STATES, ...FIVE_STATES], false],
])('%s', (_case, places, suits) => {
  expect(suitsMap(rates(places), FIELDS, sets)).toBe(suits);
});

it('states without a number column have nothing to color', () => {
  const rows = dataTable(FIVE_STATES.map((State) => ({ State, Party: 'A' }))).rows;
  expect(suitsMap(rows, { State: 'text', Party: 'text' }, sets)).toBe(false);
});
