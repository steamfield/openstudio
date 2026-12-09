/**
 * Which column `suggestMatchColumns` takes as places, against the real bundled sets: whole-number
 * columns (ranks, ages, counts) are values, not state codes, unless their header names a code or
 * the table has nothing else that could hold places.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { suggestMatchColumns } from '@openstudio/core/geography/match';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { describe, expect, it } from 'vitest';
import { loadGeography } from '../src/load';
import { COUNTIES_BY_FIPS_AS_NUMBERS } from './fixtures/us-county-places';
import { STATES_BY_NAME } from './fixtures/us-state-places';
import { WORLD_BY_NAME } from './fixtures/world-places';

/** The columns the real set `id` suggests for `rows`. */
async function suggested(id: BundledGeographyId, rows: DataRow[]): Promise<string[]> {
  const loaded = await loadGeography(id);
  return suggestMatchColumns(rows, Object.keys(rows[0] ?? {}), featureIndex(loaded.geo));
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
