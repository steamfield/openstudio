/**
 * Tables keyed to real places: a value for each state, county or country, written the way an
 * author's spreadsheet writes the place (name, code or numeric id), and cities with coordinates for
 * symbol maps. The places and their ids match the bundled boundary sets.
 */

import { startValue } from './entities';
import { MEASURES, type MeasureName } from './measures';
import { CITY_PLACES, COUNTY_PLACES, STATE_PLACES, stateOfCounty } from './places-us';
import { COUNTRY_PLACES } from './places-world';
import { DEFAULT_SEED, fakerFor } from './seed';
import {
  finishTable,
  type GeneratedTable,
  type PlaceKeys,
  rounded,
  type TableOptions,
  type ValueColumn,
} from './table-core';

/** The latest year a table of places is about. */
const YEAR = 2024;

/** How a table writes the place: its name, a short code, or the numeric id the boundaries use. */
export type PlaceStyle = 'name' | 'code' | 'id';

/** What shapes a table of places. */
export interface PlacesOptions extends TableOptions {
  /** The boundary set the places come from; US states unless pinned. */
  geography?: PlaceKeys['geography'];
  /** What the value column measures; unemployment, or life expectancy for countries. */
  measure?: MeasureName;
  /** How the place is written; the name unless pinned. */
  place?: PlaceStyle;
  /** How many places, all of the set's generated places unless pinned. */
  count?: number;
}

/** One place as a table row's place cells, and the sentence for its set. */
interface PlaceRow {
  cells: Record<string, string>;
  /** The scale for a population measure, in people. */
  people: number;
}

interface PlaceSet {
  columns: string[];
  rows: PlaceRow[];
  noun: string;
}

function statesSet(style: PlaceStyle): PlaceSet {
  const heading = style === 'id' ? 'FIPS' : 'State';
  const written = { name: 'name', code: 'code', id: 'fips' } as const;
  return {
    columns: [heading],
    noun: 'state',
    rows: STATE_PLACES.map((state) => ({
      cells: { [heading]: state[written[style]] },
      people: state.population * 1_000_000,
    })),
  };
}

function countiesSet(style: PlaceStyle): PlaceSet {
  if (style === 'id')
    return {
      columns: ['FIPS'],
      noun: 'county',
      rows: COUNTY_PLACES.map((county) => ({
        cells: { FIPS: county.fips },
        people: county.population * 1000,
      })),
    };
  return {
    columns: ['County', 'State'],
    noun: 'county',
    rows: COUNTY_PLACES.map((county) => {
      const state = stateOfCounty(county);
      return {
        cells: {
          County: `${county.name} County`,
          State: style === 'code' ? state.code : state.name,
        },
        people: county.population * 1000,
      };
    }),
  };
}

function countriesSet(style: PlaceStyle, europeOnly: boolean): PlaceSet {
  const heading = style === 'id' ? 'ISO numeric' : style === 'code' ? 'ISO3' : 'Country';
  const written = { name: 'name', code: 'iso3', id: 'id' } as const;
  return {
    columns: [heading],
    noun: 'country',
    rows: COUNTRY_PLACES.filter((country) => country.europe || !europeOnly).map((country) => ({
      cells: { [heading]: country[written[style]] },
      people: country.population * 1_000_000,
    })),
  };
}

function setFor(geography: PlaceKeys['geography'], style: PlaceStyle): PlaceSet {
  if (geography === 'us-states') return statesSet(style);
  if (geography === 'us-counties') return countiesSet(style);
  return countriesSet(style, geography === 'europe-countries');
}

/**
 * A value for each real place of one boundary set, written the way an author's spreadsheet writes
 * it. The place cells name features in the bundled set exactly, so the table matches in full;
 * `place` on the result says which set and columns.
 * @throws {RangeError} When more places are asked for than the set has, or too many cells are
 * blanked.
 * @example placesTable({ geography: 'us-counties', place: 'id', count: 12 }).rows[0] // { FIPS: '01001', ... }
 */
export function placesTable(options: PlacesOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, geography = 'us-states', place = 'name' } = options;
  const faker = fakerFor(seed, 'places');
  const measure =
    MEASURES[
      options.measure ?? (geography.endsWith('countries') ? 'lifeExpectancy' : 'unemployment')
    ];
  const set = setFor(geography, place);
  const count = options.count ?? set.rows.length;
  if (count > set.rows.length)
    throw new RangeError(`Only ${set.rows.length} ${set.noun} places are available, not ${count}.`);
  const chosen =
    count === set.rows.length ? set.rows : faker.helpers.arrayElements(set.rows, count);
  const rows = chosen.map(({ cells, people }) => ({
    ...cells,
    [measure.name]:
      measure.name === MEASURES.population.name
        ? Math.round(people * faker.number.float({ min: 0.97, max: 1.03 }))
        : rounded(startValue(faker, measure), measure.decimals),
  }));
  const value: ValueColumn = {
    heading: measure.name,
    style: measure.style,
    decimals: measure.decimals,
  };
  return finishTable(
    faker,
    {
      kind: 'places',
      columns: [...set.columns, measure.name],
      rows,
      text: {
        title: `${measure.phrase.charAt(0).toUpperCase()}${measure.phrase.slice(1)} by ${set.noun}, ${YEAR}`,
        subtitle: `${measure.name}, ${YEAR}`,
        source: geography.startsWith('us-') ? measure.usSource : measure.worldSource,
        note: measure.note,
        byline: faker.person.fullName(),
      },
      roles: {},
      place: { geography, columns: set.columns },
      values: [value],
    },
    options.missing,
  );
}

/** What shapes a table of cities. */
export interface CitiesOptions extends TableOptions {
  /** How many cities, 12 unless pinned; the largest of a random draw come first. */
  count?: number;
}

/**
 * US cities with their state, latitude, longitude and population: the shape a symbol map places
 * and sizes. Coordinates are the real ones and are never blanked.
 * @throws {RangeError} When more cities are asked for than the list holds.
 */
export function citiesTable(options: CitiesOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, count = 12 } = options;
  const faker = fakerFor(seed, 'cities');
  if (count > CITY_PLACES.length)
    throw new RangeError(`Only ${CITY_PLACES.length} cities are available, not ${count}.`);
  const chosen = faker.helpers
    .arrayElements(CITY_PLACES, count)
    .sort((a, b) => b.population - a.population);
  const rows = chosen.map((city) => ({
    City: city.name,
    State: city.state,
    Latitude: city.latitude,
    Longitude: city.longitude,
    Population: Math.round(city.population * faker.number.float({ min: 0.97, max: 1.03 })) * 1000,
  }));
  return finishTable(
    faker,
    {
      kind: 'cities',
      columns: ['City', 'State', 'Latitude', 'Longitude', 'Population'],
      rows,
      text: {
        title: 'The cities where most Americans live',
        subtitle: `Population of ${count} cities, ${YEAR}`,
        source: MEASURES.population.usSource,
        note: 'Symbols are sized by population.',
        byline: faker.person.fullName(),
      },
      roles: {},
      values: [{ heading: 'Population', style: 'count', decimals: 0 }],
    },
    options.missing,
  );
}
