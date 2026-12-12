/**
 * Which column `suggestMatchColumns` takes as places, against the real bundled sets: whole-number
 * columns (ranks, ages, counts) are values, not state codes, unless their header names a code or
 * the table has nothing else that could hold places.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { suggestMatchColumns } from '@openstudio/core/geography/match';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it } from 'vitest';
import { loadGeography } from '../src/load';
import {
  COUNTIES_BY_FIPS_AS_NUMBERS,
  COUNTIES_BY_NAME_AND_STATE,
} from './fixtures/us-county-places';
import { STATES_BY_NAME } from './fixtures/us-state-places';
import { WORLD_BY_NAME } from './fixtures/world-places';

/** The columns the real set `id` suggests for `rows`. */
async function suggested(id: BundledGeographyId, rows: DataRow[]): Promise<string[]> {
  const loaded = await loadGeography(id);
  return suggestMatchColumns(
    tableSpec(rows).data,
    Object.keys(rows[0] ?? {}),
    featureIndex(loaded.geo),
  );
}

/** The 50 states and DC by name, with their FIPS codes read as numbers (Alabama is 1). */
const STATES = STATES_BY_NAME.filter(([, id]) => id !== null && id !== '72').map(([name, id]) => ({
  name,
  fips: Number(id),
}));

describe('number columns that are values', () => {
  it.each([
    [
      'a ranked list of companies',
      STATES.map((_, position) => ({
        Company: `Company ${position + 1}`,
        Rank: position + 1,
        Revenue: 1000 + position,
      })),
    ],
    [
      'a survey by age with no place column',
      Array.from({ length: 73 }, (_, position) => ({ Age: 18 + position, Count: 100 + position })),
    ],
    [
      'groups whose seat counts happen to be state codes',
      STATES.slice(0, 20).map(({ fips }, position) => ({
        Label: `Group ${position}`,
        Seats: fips,
      })),
    ],
  ])('suggests nothing for %s', async (_table, rows) => {
    expect(await suggested('us-states', rows)).toEqual([]);
  });
});

describe('number columns that are codes', () => {
  it('takes county FIPS written as numbers beside county names, under a FIPS header', async () => {
    const rows = COUNTIES_BY_FIPS_AS_NUMBERS.map(([fips], position) => ({
      FIPS: fips,
      County: `County ${position}`,
      Population: 1000 * (position + 1),
    }));
    expect(await suggested('us-counties', rows)).toEqual(['FIPS']);
  });

  it('takes a GEOID column of county codes as numbers', async () => {
    const rows = COUNTIES_BY_FIPS_AS_NUMBERS.map(([fips], position) => ({
      GEOID: fips,
      Value: position,
    }));
    expect(await suggested('us-counties', rows)).toEqual(['GEOID']);
  });

  it('takes a lower-case fips column of numbers beside state names it ties with', async () => {
    const rows = STATES.map(({ name, fips }, position) => ({
      fips,
      Name: `Office ${name}`,
      Rate: position,
    }));
    expect(await suggested('us-states', rows)).toEqual(['fips']);
  });

  it('takes country names over their ISO numbers, and ISO numbers alone', async () => {
    const countries = WORLD_BY_NAME.filter(([, id]) => id !== null).map(([Country, id]) => ({
      Country,
      ISO: Number(id),
      Value: 1,
    }));
    expect(await suggested('world-countries', countries)).toEqual(['Country']);
    const codesOnly = countries.map(({ ISO, Value }) => ({ ISO, Value }));
    expect(await suggested('world-countries', codesOnly)).toEqual(['ISO']);
  });

  it('takes an id column of state FIPS numbers in a table with no text', async () => {
    const rows = STATES.map(({ fips }, position) => ({ id: fips, value: position }));
    expect(await suggested('us-states', rows)).toEqual(['id']);
  });

  it('takes state FIPS numbers under any header when there is no text and they are no run', async () => {
    const rows = STATES.map(({ fips }) => ({ Number: fips, Value: 3 }));
    expect(await suggested('us-states', rows)).toEqual(['Number']);
  });

  it('takes zero-padded codes written as text under any header', async () => {
    const rows = STATES.map(({ fips }, position) => ({
      Place: String(fips).padStart(2, '0'),
      Rank: position + 1,
    }));
    expect(await suggested('us-states', rows)).toEqual(['Place']);
  });
});

describe('county tables', () => {
  /** County names with their state, for the rows that name one county; the values are made up. */
  const COUNTIES = COUNTIES_BY_NAME_AND_STATE.map(([County, State, fips], position) => ({
    FIPS: fips,
    County,
    State,
    Value: 10 + position,
  }));
  const without = <K extends string>(rows: Record<string, unknown>[], ...dropped: K[]) =>
    rows.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([key]) => !dropped.includes(key as K))),
    );

  it('pairs the county column with a state column of names, postal codes and FIPS', async () => {
    expect(await suggested('us-counties', without(COUNTIES, 'FIPS'))).toEqual(['County', 'State']);
  });

  it('pairs the county column with a state column of full names', async () => {
    const named = COUNTIES.filter(({ State }) => typeof State === 'string' && State.length > 2);
    expect(await suggested('us-counties', without(named, 'FIPS'))).toEqual(['County', 'State']);
  });

  it('takes a FIPS column alone, which matches every row without a state', async () => {
    expect(await suggested('us-counties', COUNTIES)).toEqual(['FIPS']);
  });

  it('takes the county column alone when the table has no state column', async () => {
    expect(await suggested('us-counties', without(COUNTIES, 'FIPS', 'State'))).toEqual(['County']);
  });

  it('pairs the county column with the leftmost of two state columns that both match every row', async () => {
    const rows = [
      ['Jefferson County', 'Alabama', 'AL'],
      ['Jefferson County', 'Texas', 'TX'],
      ['Washington County', 'Oregon', 'OR'],
      ['Washington County', 'Pennsylvania', 'PA'],
      ['Cook County', 'Illinois', 'IL'],
      ['Cook County', 'Georgia', 'GA'],
      ['Richmond County', 'New York', 'NY'],
      ['Richmond County', 'Georgia', 'GA'],
    ].map(([County, State, Postal], position) => ({ County, State, Postal, Value: position }));
    expect(await suggested('us-counties', rows)).toEqual(['County', 'State']);
    const postalFirst = rows.map(({ County, State, Postal, Value }) => ({
      County,
      Postal,
      State,
      Value,
    }));
    expect(await suggested('us-counties', postalFirst)).toEqual(['County', 'Postal']);
  });

  it('pairs county and state when every row is in one state, though the state alone names a county on every row', async () => {
    // 'Oregon' alone finds Oregon County, Missouri on all three rows; the pair finds two (one typo).
    const rows = [
      { County: 'Multnomah', State: 'Oregon', Rate: 4.1 },
      { County: 'Washingtn', State: 'Oregon', Rate: 3.8 },
      { County: 'Lane', State: 'Oregon', Rate: 4.6 },
    ];
    expect(await suggested('us-counties', rows)).toEqual(['County', 'State']);
  });

  it('pairs distinct county names with one state written as a postal code', async () => {
    const rows = ['Multnomah', 'Clackamas', 'Deschutes', 'Tillamook', 'Klamath', 'Umatilla'].map(
      (County, position) => ({ County, State: 'OR', Rate: 3 + position / 10 }),
    );
    expect(await suggested('us-counties', rows)).toEqual(['County', 'State']);
  });

  it('pairs county names that are also state names with the state column beside them', async () => {
    const rows = [
      { County: 'Washington', State: 'Oregon', Rate: 3.9 },
      { County: 'Iowa', State: 'Wisconsin', Rate: 2.7 },
      { County: 'Nevada', State: 'California', Rate: 4.4 },
      { County: 'Texas', State: 'Missouri', Rate: 3.1 },
    ];
    expect(await suggested('us-counties', rows)).toEqual(['County', 'State']);
  });

  it('keeps a constant country column as the places on a set whose regions have no parent', async () => {
    const rows = ['Paris', 'Lyon', 'Marseille'].map((City, position) => ({
      City,
      Country: 'France',
      Rate: 5 + position,
    }));
    expect(await suggested('world-countries', rows)).toEqual(['Country']);
  });

  it('pairs nothing on a set whose regions have no parent', async () => {
    expect(await suggested('us-states', without(COUNTIES, 'FIPS', 'County'))).toEqual(['State']);
  });
});
