/**
 * Real US places for generated tables: every state and DC, a sample of counties and a list of
 * cities with coordinates. FIPS codes match the bundled `us-states` and `us-counties` sets, so a
 * generated table matches them; `packages/geography/test` checks each entry against the real sets,
 * because core tests may not import `@openstudio/geography`. Populations are rounded and only
 * give generated numbers believable ranges.
 */

/** One state, DC included. */
export interface StatePlace {
  /** The two-digit FIPS code, which is also the bundled feature id. */
  fips: string;
  name: string;
  /** The postal code, such as `OH`. */
  code: string;
  /** Population in millions. */
  population: number;
  /** Longitude and latitude near the middle of the state. */
  at: [longitude: number, latitude: number];
}

type StateRow = [
  fips: string,
  name: string,
  code: string,
  population: number,
  lon: number,
  lat: number,
];

const STATE_ROWS: readonly StateRow[] = [
  ['01', 'Alabama', 'AL', 5.1, -86.8, 32.8],
  ['02', 'Alaska', 'AK', 0.73, -152, 64],
  ['04', 'Arizona', 'AZ', 7.4, -111.7, 34.2],
  ['05', 'Arkansas', 'AR', 3.07, -92.4, 34.9],
  ['06', 'California', 'CA', 39, -119.5, 37.2],
  ['08', 'Colorado', 'CO', 5.88, -105.5, 39],
  ['09', 'Connecticut', 'CT', 3.62, -72.7, 41.6],
  ['10', 'Delaware', 'DE', 1.02, -75.5, 39],
  ['11', 'District of Columbia', 'DC', 0.68, -77, 38.9],
  ['12', 'Florida', 'FL', 22.6, -81.6, 28.6],
  ['13', 'Georgia', 'GA', 11, -83.4, 32.7],
  ['15', 'Hawaii', 'HI', 1.44, -156.3, 20.2],
  ['16', 'Idaho', 'ID', 1.96, -114.6, 44.4],
  ['17', 'Illinois', 'IL', 12.5, -89.2, 40],
  ['18', 'Indiana', 'IN', 6.86, -86.3, 39.9],
  ['19', 'Iowa', 'IA', 3.2, -93.5, 42.1],
  ['20', 'Kansas', 'KS', 2.94, -98.4, 38.5],
  ['21', 'Kentucky', 'KY', 4.5, -85.3, 37.5],
  ['22', 'Louisiana', 'LA', 4.57, -92, 31],
  ['23', 'Maine', 'ME', 1.4, -69.2, 45.4],
  ['24', 'Maryland', 'MD', 6.18, -76.8, 39],
  ['25', 'Massachusetts', 'MA', 7, -71.8, 42.3],
  ['26', 'Michigan', 'MI', 10, -84.7, 44.3],
  ['27', 'Minnesota', 'MN', 5.74, -94.3, 46.3],
  ['28', 'Mississippi', 'MS', 2.94, -89.7, 32.7],
  ['29', 'Missouri', 'MO', 6.2, -92.5, 38.4],
  ['30', 'Montana', 'MT', 1.13, -109.6, 47],
  ['31', 'Nebraska', 'NE', 1.98, -99.8, 41.5],
  ['32', 'Nevada', 'NV', 3.19, -116.6, 39.3],
  ['33', 'New Hampshire', 'NH', 1.4, -71.6, 43.7],
  ['34', 'New Jersey', 'NJ', 9.29, -74.7, 40.1],
  ['35', 'New Mexico', 'NM', 2.1, -106.1, 34.4],
  ['36', 'New York', 'NY', 19.6, -75.5, 42.9],
  ['37', 'North Carolina', 'NC', 10.8, -79.4, 35.5],
  ['38', 'North Dakota', 'ND', 0.78, -100.5, 47.5],
  ['39', 'Ohio', 'OH', 11.8, -82.8, 40.3],
  ['40', 'Oklahoma', 'OK', 4.05, -97.5, 35.6],
  ['41', 'Oregon', 'OR', 4.23, -120.5, 43.9],
  ['42', 'Pennsylvania', 'PA', 12.96, -77.8, 40.9],
  ['44', 'Rhode Island', 'RI', 1.1, -71.5, 41.7],
  ['45', 'South Carolina', 'SC', 5.4, -80.9, 33.9],
  ['46', 'South Dakota', 'SD', 0.92, -100.2, 44.4],
  ['47', 'Tennessee', 'TN', 7.05, -86.3, 35.8],
  ['48', 'Texas', 'TX', 30.5, -99.3, 31.5],
  ['49', 'Utah', 'UT', 3.4, -111.7, 39.3],
  ['50', 'Vermont', 'VT', 0.65, -72.7, 44],
  ['51', 'Virginia', 'VA', 8.7, -78.7, 37.5],
  ['53', 'Washington', 'WA', 7.8, -120.5, 47.4],
  ['54', 'West Virginia', 'WV', 1.77, -80.6, 38.6],
  ['55', 'Wisconsin', 'WI', 5.9, -89.9, 44.6],
  ['56', 'Wyoming', 'WY', 0.58, -107.5, 43],
];

/** Fifty states and DC, in FIPS order. */
export const STATE_PLACES: readonly StatePlace[] = STATE_ROWS.map(
  ([fips, name, code, population, longitude, latitude]) => ({
    fips,
    name,
    code,
    population,
    at: [longitude, latitude],
  }),
);

/** One county, named as the bundled set names it (without "County"). */
export interface CountyPlace {
  /** The five-digit FIPS code, which is also the bundled feature id. */
  fips: string;
  /** The Census name without its suffix, such as `Cook`. */
  name: string;
  /** The state's two-digit FIPS code. */
  stateFips: string;
  /** Population in thousands. */
  population: number;
}

type CountyRow = [fips: string, name: string, population: number];

const COUNTY_ROWS: readonly CountyRow[] = [
  ['01001', 'Autauga', 59],
  ['01003', 'Baldwin', 250],
  ['04013', 'Maricopa', 4500],
  ['05119', 'Pulaski', 390],
  ['06037', 'Los Angeles', 9800],
  ['06073', 'San Diego', 3300],
  ['06075', 'San Francisco', 810],
  ['08031', 'Denver', 715],
  ['12086', 'Miami-Dade', 2700],
  ['13121', 'Fulton', 1070],
  ['15003', 'Honolulu', 1000],
  ['16001', 'Ada', 520],
  ['17031', 'Cook', 5100],
  ['18097', 'Marion', 970],
  ['25025', 'Suffolk', 800],
  ['26163', 'Wayne', 1750],
  ['27053', 'Hennepin', 1280],
  ['30111', 'Yellowstone', 165],
  ['31055', 'Douglas', 590],
  ['32003', 'Clark', 2300],
  ['34003', 'Bergen', 955],
  ['35001', 'Bernalillo', 675],
  ['36047', 'Kings', 2640],
  ['36061', 'New York', 1600],
  ['37119', 'Mecklenburg', 1170],
  ['39035', 'Cuyahoga', 1250],
  ['41051', 'Multnomah', 800],
  ['42003', 'Allegheny', 1230],
  ['42101', 'Philadelphia', 1550],
  ['47157', 'Shelby', 925],
  ['48029', 'Bexar', 2090],
  ['48113', 'Dallas', 2600],
  ['48201', 'Harris', 4750],
  ['49035', 'Salt Lake', 1190],
  ['51059', 'Fairfax', 1150],
  ['53033', 'King', 2270],
  ['53063', 'Spokane', 540],
  ['55079', 'Milwaukee', 945],
];

/** Thirty-eight counties across thirty states, in FIPS order, none of them an independent city. */
export const COUNTY_PLACES: readonly CountyPlace[] = COUNTY_ROWS.map(
  ([fips, name, population]) => ({ fips, name, stateFips: fips.slice(0, 2), population }),
);

/** The state a county sits in. @throws {Error} When the county's state is not in the list. */
export function stateOfCounty(county: CountyPlace): StatePlace {
  const state = STATE_PLACES.find(({ fips }) => fips === county.stateFips);
  if (!state) throw new Error(`County ${county.fips} names state ${county.stateFips}, not listed.`);
  return state;
}

/** One city with coordinates, for symbol maps. */
export interface CityPlace {
  name: string;
  /** The state's postal code. */
  state: string;
  latitude: number;
  longitude: number;
  /** Population in thousands. */
  population: number;
}

type CityRow = [
  name: string,
  state: string,
  latitude: number,
  longitude: number,
  population: number,
];

const CITY_ROWS: readonly CityRow[] = [
  ['New York', 'NY', 40.71, -74.01, 8258],
  ['Los Angeles', 'CA', 34.05, -118.24, 3820],
  ['Chicago', 'IL', 41.88, -87.63, 2664],
  ['Houston', 'TX', 29.76, -95.37, 2314],
  ['Phoenix', 'AZ', 33.45, -112.07, 1650],
  ['Philadelphia', 'PA', 39.95, -75.17, 1550],
  ['San Antonio', 'TX', 29.42, -98.49, 1470],
  ['San Diego', 'CA', 32.72, -117.16, 1380],
  ['Dallas', 'TX', 32.78, -96.8, 1300],
  ['Jacksonville', 'FL', 30.33, -81.66, 985],
  ['Austin', 'TX', 30.27, -97.74, 980],
  ['Charlotte', 'NC', 35.23, -80.84, 912],
  ['Columbus', 'OH', 39.96, -83, 905],
  ['Indianapolis', 'IN', 39.77, -86.16, 880],
  ['Seattle', 'WA', 47.61, -122.33, 750],
  ['Denver', 'CO', 39.74, -104.99, 715],
  ['Nashville', 'TN', 36.16, -86.78, 690],
  ['Boston', 'MA', 42.36, -71.06, 650],
  ['Portland', 'OR', 45.52, -122.68, 650],
  ['Detroit', 'MI', 42.33, -83.05, 630],
  ['Memphis', 'TN', 35.15, -90.05, 620],
  ['Kansas City', 'MO', 39.1, -94.58, 510],
  ['Atlanta', 'GA', 33.75, -84.39, 510],
  ['Miami', 'FL', 25.76, -80.19, 455],
  ['Minneapolis', 'MN', 44.98, -93.27, 430],
  ['New Orleans', 'LA', 29.95, -90.07, 370],
  ['Cleveland', 'OH', 41.5, -81.69, 360],
  ['Honolulu', 'HI', 21.31, -157.86, 345],
  ['Anchorage', 'AK', 61.22, -149.9, 290],
  ['Salt Lake City', 'UT', 40.76, -111.89, 210],
];

/** Thirty US cities, largest first, each with its coordinates. */
export const CITY_PLACES: readonly CityPlace[] = CITY_ROWS.map(
  ([name, state, latitude, longitude, population]) => ({
    name,
    state,
    latitude,
    longitude,
    population,
  }),
);
