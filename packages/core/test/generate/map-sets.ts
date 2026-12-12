/**
 * Boundary sets for generated map projects: one square per real place, written with the names and
 * codes the bundled sets carry, so a generated table matches every feature. Core tests may not
 * import `@openstudio/geography`, so these stand in for the real sets; `packages/geography/test`
 * checks each place here against the real set it stands for.
 */

import type { GeographyLookup } from '../../src/geography/types';
import { type BundledSet, type FixtureFeature, topologyOf } from '../fixtures/map-geographies';
import { COUNTY_PLACES, STATE_PLACES, stateOfCounty } from './places-us';
import { COUNTRY_PLACES } from './places-world';

function squareAt([longitude, latitude]: [number, number], size: number): [number, number] {
  return [longitude - size / 2, latitude - size / 2];
}

const STATE_FEATURES: FixtureFeature[] = STATE_PLACES.map((state) => ({
  id: state.fips,
  name: state.name,
  codes: [state.fips, state.code],
  at: squareAt(state.at, 1),
}));

const COUNTRY_FEATURES: FixtureFeature[] = COUNTRY_PLACES.map((country) => ({
  id: country.id,
  name: country.name,
  codes: [country.id, country.iso2, country.iso3],
  at: squareAt(country.at, 2),
}));

const COUNTY_FEATURES: FixtureFeature[] = COUNTY_PLACES.map((county) => {
  const state = stateOfCounty(county);
  // Counties of one state sit side by side, so no two squares cover each other.
  const beside = COUNTY_PLACES.filter(({ stateFips }) => stateFips === county.stateFips).indexOf(
    county,
  );
  return {
    id: county.fips,
    name: county.name,
    codes: [county.fips],
    aliases: [`${county.name} County`],
    parent: state.fips,
    parentTerms: [state.name, state.fips, state.code],
    at: squareAt([state.at[0] + beside * 0.5, state.at[1]], 0.4),
  };
});

/** Every state and DC as `us-states` loads them. */
export const ALL_US_STATES: BundledSet = {
  id: 'us-states',
  name: 'US states',
  geo: {
    features: topologyOf('states', STATE_FEATURES, 1),
    objectKey: 'states',
    idField: 'id',
    projection: 'albersUsa',
  },
  keyParts: 1,
};

/** The generator's counties as `us-counties` loads them, two key parts. */
export const ALL_US_COUNTIES: BundledSet = {
  id: 'us-counties',
  name: 'US counties',
  geo: {
    features: topologyOf('counties', COUNTY_FEATURES, 0.4),
    objectKey: 'counties',
    idField: 'id',
    projection: 'albersUsa',
  },
  keyParts: 2,
};

/** The generator's countries as `world-countries` loads them. */
export const ALL_WORLD_COUNTRIES: BundledSet = {
  id: 'world-countries',
  name: 'World countries',
  geo: {
    features: topologyOf('countries', COUNTRY_FEATURES, 2),
    objectKey: 'countries',
    idField: 'id',
    projection: 'equalEarth',
  },
  keyParts: 1,
};

/** The generator's European countries as `europe-countries` loads them. */
export const ALL_EUROPE_COUNTRIES: BundledSet = {
  id: 'europe-countries',
  name: 'Europe countries',
  geo: {
    features: topologyOf(
      'countries',
      COUNTRY_FEATURES.filter((_, index) => COUNTRY_PLACES[index].europe),
      2,
    ),
    objectKey: 'countries',
    idField: 'id',
    projection: 'equalEarth',
  },
  keyParts: 1,
};

/** What the editor hands operations once the generator's sets have loaded. */
export const GENERATED_SETS: GeographyLookup = (id) =>
  [ALL_US_STATES, ALL_US_COUNTIES, ALL_WORLD_COUNTRIES, ALL_EUROPE_COUNTRIES].find(
    (set) => set.id === id,
  );
