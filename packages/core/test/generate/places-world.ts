/**
 * Real countries for generated tables, with the ids and codes the bundled `world-countries` set
 * uses, so a generated table matches that set (and, where `europe` is true, `europe-countries`).
 * Core tests may not import `@openstudio/geography`, so `packages/geography/test` checks every
 * entry here against the real set. Figures are rounded, plausible mid-2020s values: they give
 * generated numbers believable ranges and are not a source to cite.
 */

/** One country as the generator knows it. */
export interface CountryPlace {
  /** The world-atlas feature id: the zero-padded ISO 3166-1 numeric code. */
  id: string;
  name: string;
  iso2: string;
  iso3: string;
  /** The world region a table groups it under. */
  region: 'Africa' | 'Americas' | 'Asia' | 'Europe' | 'Oceania';
  /** Population in millions. */
  population: number;
  /** GDP per person in thousands of US dollars. */
  gdpPerCapita: number;
  /** Life expectancy at birth in years. */
  lifeExpectancy: number;
  /** Whether the bundled `europe-countries` set draws it. */
  europe: boolean;
  /** Longitude and latitude near the middle of the country. */
  at: [longitude: number, latitude: number];
}

type Row = [
  id: string,
  name: string,
  iso2: string,
  iso3: string,
  region: CountryPlace['region'],
  population: number,
  gdpPerCapita: number,
  lifeExpectancy: number,
  europe: boolean,
  longitude: number,
  latitude: number,
];

const ROWS: readonly Row[] = [
  ['840', 'United States', 'US', 'USA', 'Americas', 335, 82, 78.5, false, -100, 38],
  ['124', 'Canada', 'CA', 'CAN', 'Americas', 40, 54, 82.6, false, -100, 56],
  ['484', 'Mexico', 'MX', 'MEX', 'Americas', 128, 11.5, 75.1, false, -102, 23],
  ['076', 'Brazil', 'BR', 'BRA', 'Americas', 216, 10.1, 75.9, false, -52, -10],
  ['032', 'Argentina', 'AR', 'ARG', 'Americas', 46, 13.7, 76.7, false, -64, -34],
  ['152', 'Chile', 'CL', 'CHL', 'Americas', 19.6, 17.1, 80.7, false, -71, -33],
  ['170', 'Colombia', 'CO', 'COL', 'Americas', 52, 6.9, 77.3, false, -74, 4],
  ['604', 'Peru', 'PE', 'PER', 'Americas', 34, 7.7, 77.4, false, -75, -10],
  ['826', 'United Kingdom', 'GB', 'GBR', 'Europe', 68, 49, 81.3, true, -2, 54],
  ['372', 'Ireland', 'IE', 'IRL', 'Europe', 5.3, 103, 82.8, true, -8, 53],
  ['250', 'France', 'FR', 'FRA', 'Europe', 68, 45, 83, true, 2, 46],
  ['276', 'Germany', 'DE', 'DEU', 'Europe', 84, 52, 81.2, true, 10, 51],
  ['380', 'Italy', 'IT', 'ITA', 'Europe', 59, 38, 83.5, true, 12, 42],
  ['724', 'Spain', 'ES', 'ESP', 'Europe', 48, 33, 83.4, true, -4, 40],
  ['620', 'Portugal', 'PT', 'PRT', 'Europe', 10.4, 27, 81.9, true, -8, 39.5],
  ['528', 'Netherlands', 'NL', 'NLD', 'Europe', 17.9, 62, 82.3, true, 5, 52],
  ['056', 'Belgium', 'BE', 'BEL', 'Europe', 11.7, 55, 82, true, 4.5, 50.6],
  ['756', 'Switzerland', 'CH', 'CHE', 'Europe', 8.8, 93, 83.9, true, 8, 46.8],
  ['040', 'Austria', 'AT', 'AUT', 'Europe', 9.1, 56, 81.7, true, 14, 47.5],
  ['752', 'Sweden', 'SE', 'SWE', 'Europe', 10.5, 56, 83.2, true, 16, 62],
  ['578', 'Norway', 'NO', 'NOR', 'Europe', 5.5, 87, 83.2, true, 9, 62],
  ['208', 'Denmark', 'DK', 'DNK', 'Europe', 5.9, 68, 81.9, true, 10, 56],
  ['246', 'Finland', 'FI', 'FIN', 'Europe', 5.6, 54, 82, true, 26, 64],
  ['616', 'Poland', 'PL', 'POL', 'Europe', 37.7, 20, 77.6, true, 19, 52],
  ['203', 'Czechia', 'CZ', 'CZE', 'Europe', 10.8, 30, 79.3, true, 15.5, 49.8],
  ['300', 'Greece', 'GR', 'GRC', 'Europe', 10.4, 22, 81.1, true, 22, 39],
  ['348', 'Hungary', 'HU', 'HUN', 'Europe', 9.6, 22, 76.7, true, 19.5, 47],
  ['642', 'Romania', 'RO', 'ROU', 'Europe', 19, 18, 76.1, true, 25, 46],
  ['804', 'Ukraine', 'UA', 'UKR', 'Europe', 37, 5, 73, true, 31, 49],
  ['792', 'Turkey', 'TR', 'TUR', 'Asia', 85, 12.8, 77.7, true, 35, 39],
  ['818', 'Egypt', 'EG', 'EGY', 'Africa', 112, 3.5, 70.2, false, 30, 27],
  ['566', 'Nigeria', 'NG', 'NGA', 'Africa', 224, 1.6, 54.7, false, 8, 9.5],
  ['404', 'Kenya', 'KE', 'KEN', 'Africa', 55, 2.1, 62.8, false, 38, 0.5],
  ['231', 'Ethiopia', 'ET', 'ETH', 'Africa', 126, 1.2, 67.8, false, 40, 8.5],
  ['710', 'South Africa', 'ZA', 'ZAF', 'Africa', 60, 6.3, 62.3, false, 25, -29],
  ['288', 'Ghana', 'GH', 'GHA', 'Africa', 34, 2.4, 64.1, false, -1.2, 7.9],
  ['504', 'Morocco', 'MA', 'MAR', 'Africa', 37, 3.7, 74, false, -6.5, 32],
  ['682', 'Saudi Arabia', 'SA', 'SAU', 'Asia', 36, 32, 77.6, false, 45, 24],
  ['376', 'Israel', 'IL', 'ISR', 'Asia', 9.8, 54, 82.6, false, 35, 31],
  ['364', 'Iran', 'IR', 'IRN', 'Asia', 89, 4.7, 77.4, false, 53, 32],
  ['356', 'India', 'IN', 'IND', 'Asia', 1428, 2.5, 67.7, false, 79, 22],
  ['586', 'Pakistan', 'PK', 'PAK', 'Asia', 240, 1.5, 66.1, false, 70, 30],
  ['050', 'Bangladesh', 'BD', 'BGD', 'Asia', 173, 2.6, 72.4, false, 90, 24],
  ['156', 'China', 'CN', 'CHN', 'Asia', 1410, 12.7, 78.2, false, 103, 35],
  ['392', 'Japan', 'JP', 'JPN', 'Asia', 124, 33.8, 84.8, false, 138, 37],
  ['410', 'South Korea', 'KR', 'KOR', 'Asia', 51.7, 33.1, 83.5, false, 128, 36.5],
  ['360', 'Indonesia', 'ID', 'IDN', 'Asia', 277, 4.9, 68.1, false, 113, -2],
  ['704', 'Vietnam', 'VN', 'VNM', 'Asia', 99, 4.3, 73.6, false, 106, 16],
  ['764', 'Thailand', 'TH', 'THA', 'Asia', 72, 7.1, 78.7, false, 101, 15],
  ['608', 'Philippines', 'PH', 'PHL', 'Asia', 117, 3.9, 69.3, false, 122, 12.5],
  ['036', 'Australia', 'AU', 'AUS', 'Oceania', 26.6, 65, 83.3, false, 134, -25],
  ['554', 'New Zealand', 'NZ', 'NZL', 'Oceania', 5.2, 48, 82.1, false, 172, -41],
];

/** Fifty-one real countries, in a fixed order, each in a bundled set. */
export const COUNTRY_PLACES: readonly CountryPlace[] = ROWS.map(
  ([
    id,
    name,
    iso2,
    iso3,
    region,
    population,
    gdpPerCapita,
    lifeExpectancy,
    europe,
    longitude,
    latitude,
  ]) => ({
    id,
    name,
    iso2,
    iso3,
    region,
    population,
    gdpPerCapita,
    lifeExpectancy,
    europe,
    at: [longitude, latitude],
  }),
);
