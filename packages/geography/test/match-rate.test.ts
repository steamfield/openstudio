import type { DataRow } from '@opendata-ai/openchart-core';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { matchRegions } from '@openstudio/core/geography/match';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { describe, expect, it } from 'vitest';
import { loadGeography } from '../src/load';
import { EUROPE_BY_NAME_WITH_DIACRITICS, KOSOVO } from './fixtures/europe-places';
import {
  COUNTIES_BY_FIPS,
  COUNTIES_BY_FIPS_AS_NUMBERS,
  COUNTIES_BY_NAME_AND_STATE,
} from './fixtures/us-county-places';
import {
  STATES_BY_AP_ABBREVIATION,
  STATES_BY_NAME,
  STATES_BY_POSTAL_CODE,
} from './fixtures/us-state-places';
import {
  type PlaceRow,
  WORLD_BY_ISO3,
  WORLD_BY_NAME,
  WORLD_MIXED_WITH_TYPOS,
} from './fixtures/world-places';

/**
 * Ten tables as authors paste them, matched against the real bundled sets: every table must place
 * at least 95% of its rows, and each row must land on the region its author meant. The world and
 * US states tables run against phase 1's loader and pass today; the counties and Europe tables
 * wait for the sets, which refuse to load until then.
 */

const MINIMUM_MATCH_SHARE = 0.95;

/** What matching a table gives: the key of each row, in order, and the share of rows that got one. */
async function matchTable(
  geography: BundledGeographyId,
  columns: string[],
  rows: DataRow[],
): Promise<{ keys: (string | null)[]; share: number }> {
  const loaded = await loadGeography(geography);
  const { keys } = matchRegions(rows, { columns }, featureIndex(loaded.geo));
  return { keys, share: keys.filter((key) => key !== null).length / rows.length };
}

/** A one-column table of places and a number beside each. */
function placeRows(column: string, table: readonly PlaceRow[]): DataRow[] {
  return table.map(([place], position) => ({ [column]: place, Value: position + 1 }));
}

/** The id of the feature named "Kosovo" in the Europe set, which the set assigns. */
async function kosovoId(): Promise<string> {
  const loaded = await loadGeography('europe-countries');
  const topology = loaded.geo.features as Topology;
  const { features } = feature(topology, topology.objects[loaded.geo.objectKey as string]) as {
    features: { id?: string | number; properties: { name?: string } }[];
  };
  const found = features.find((item) => item.properties.name === 'Kosovo');
  if (found?.id === undefined) throw new Error('The Europe set has no feature named Kosovo.');
  return String(found.id);
}

describe('world countries', () => {
  it('matches a table of country names', async () => {
    const { keys, share } = await matchTable(
      'world-countries',
      ['Country'],
      placeRows('Country', WORLD_BY_NAME),
    );

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(WORLD_BY_NAME.map(([, featureId]) => featureId));
  });

  it('matches a table of ISO three-letter codes', async () => {
    const { keys, share } = await matchTable(
      'world-countries',
      ['ISO3'],
      placeRows('ISO3', WORLD_BY_ISO3),
    );

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(WORLD_BY_ISO3.map(([, featureId]) => featureId));
  });

  it('matches names and codes mixed, and leaves the misspelled one unmatched', async () => {
    const { keys, share } = await matchTable(
      'world-countries',
      ['Country'],
      placeRows('Country', WORLD_MIXED_WITH_TYPOS),
    );

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(WORLD_MIXED_WITH_TYPOS.map(([, featureId]) => featureId));
  });
});

describe('US states', () => {
  it('matches a table of state names', async () => {
    const { keys, share } = await matchTable(
      'us-states',
      ['State'],
      placeRows('State', STATES_BY_NAME),
    );

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(STATES_BY_NAME.map(([, featureId]) => featureId));
  });

  it('matches a table of postal codes', async () => {
    const { keys, share } = await matchTable(
      'us-states',
      ['State'],
      placeRows('State', STATES_BY_POSTAL_CODE),
    );

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(STATES_BY_POSTAL_CODE.map(([, featureId]) => featureId));
  });

  it('matches a table of AP abbreviations', async () => {
    const { keys, share } = await matchTable(
      'us-states',
      ['State'],
      placeRows('State', STATES_BY_AP_ABBREVIATION),
    );

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(STATES_BY_AP_ABBREVIATION.map(([, featureId]) => featureId));
  });
});

describe('US counties', () => {
  it('matches a table of FIPS codes read as text', async () => {
    const rows = COUNTIES_BY_FIPS.map(([fips], position) => ({ FIPS: fips, Rate: position + 1 }));

    const { keys, share } = await matchTable('us-counties', ['FIPS'], rows);

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(COUNTIES_BY_FIPS.map(([, featureId]) => featureId));
  });

  it('matches a table of FIPS codes read as numbers, which lost their leading zero', async () => {
    const rows = COUNTIES_BY_FIPS_AS_NUMBERS.map(([fips], position) => ({
      FIPS: fips,
      Rate: position + 1,
    }));

    const { keys, share } = await matchTable('us-counties', ['FIPS'], rows);

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(COUNTIES_BY_FIPS_AS_NUMBERS.map(([, featureId]) => featureId));
  });

  it('matches a table of county names and states, written as names, postal codes and FIPS', async () => {
    const rows = COUNTIES_BY_NAME_AND_STATE.map(([County, State], position) => ({
      County,
      State,
      Rate: position + 1,
    }));

    const { keys, share } = await matchTable('us-counties', ['County', 'State'], rows);

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(COUNTIES_BY_NAME_AND_STATE.map(([, , featureId]) => featureId));
  });
});

describe('Europe countries', () => {
  it('matches a table of country names with diacritics, Kosovo and one place outside Europe', async () => {
    const { keys, share } = await matchTable(
      'europe-countries',
      ['Country'],
      placeRows('Country', EUROPE_BY_NAME_WITH_DIACRITICS),
    );
    const kosovo = await kosovoId();

    expect(share).toBeGreaterThanOrEqual(MINIMUM_MATCH_SHARE);
    expect(keys).toEqual(
      EUROPE_BY_NAME_WITH_DIACRITICS.map(([, featureId]) =>
        featureId === KOSOVO ? kosovo : featureId,
      ),
    );
  });
});
