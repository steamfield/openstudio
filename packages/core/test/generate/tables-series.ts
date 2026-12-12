/**
 * Tables of values over time and across places: a measure by year and place, a ranking, a
 * breakdown into groups, a change between two years, and two measures plotted against each other.
 */
import type { Faker } from '@faker-js/faker';
import {
  type EntityKind,
  pickEntities,
  sharedWobble,
  sourceFor,
  startValue,
  walkValues,
} from './entities';
import { MEASURES, type Measure, type MeasureName } from './measures';
import { COUNTRY_PLACES } from './places-world';
import { DEFAULT_SEED, fakerFor } from './seed';
import {
  finishTable,
  type GeneratedTable,
  rounded,
  type TableOptions,
  type TableText,
} from './table-core';

/** The latest year a generated series ends on unless a test pins it. */
export const LATEST_YEAR = 2024;

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function textFor(
  faker: Faker,
  title: string,
  subtitle: string,
  measure: Measure,
  kind: EntityKind,
): TableText {
  return {
    title,
    subtitle,
    source: sourceFor(measure, kind),
    note: measure.note,
    byline: faker.person.fullName(),
  };
}

/** What shapes a table of one measure over years and places. */
export interface TimeSeriesOptions extends TableOptions {
  /** What is measured; the seed picks one when a test does not. */
  measure?: MeasureName;
  /** The kind of place; states unless pinned. */
  entities?: EntityKind;
  /** How many places, 4 unless pinned. One makes a single series. */
  entityCount?: number;
  /** Exactly these places, in this order, instead of drawing them. */
  entityNames?: readonly string[];
  /** How many years, 10 unless pinned. */
  yearCount?: number;
  /** The last year, 2024 unless pinned. */
  lastYear?: number;
}

/**
 * One measure by place and year, in the long shape reporters paste: Year, place, value. Values
 * trend the way the measure does, each place at its own pace.
 * @throws {RangeError} When more places are asked for than exist, or more cells are blanked than
 * the table can spare.
 * @example timeSeriesTable({ measure: 'unemployment', entityCount: 3, yearCount: 6 }).rows.length // 18
 */
export function timeSeriesTable(options: TimeSeriesOptions = {}): GeneratedTable {
  const {
    seed = DEFAULT_SEED,
    entities: kind = 'states',
    entityCount = 4,
    yearCount = 10,
  } = options;
  const { lastYear = LATEST_YEAR, missing = 0 } = options;
  const faker = fakerFor(seed, 'timeSeries');
  const measureName =
    options.measure ?? faker.helpers.arrayElement(Object.keys(MEASURES) as MeasureName[]);
  const measure = MEASURES[measureName];
  const places = pickEntities(faker, kind, entityCount, options.entityNames);
  const firstYear = lastYear - yearCount + 1;
  const wobble = sharedWobble(faker, yearCount);
  const rows = places.names.flatMap((name) => {
    const values = walkValues(faker, measure, startValue(faker, measure), wobble);
    return values.map((value, step) => ({
      Year: String(firstYear + step),
      [places.heading]: name,
      [measure.name]: value,
    }));
  });
  const single = places.names.length === 1;
  const where = single ? `in ${places.names[0]}` : `by ${places.heading.toLowerCase()}`;
  return finishTable(
    faker,
    {
      kind: 'timeSeries',
      columns: ['Year', places.heading, measure.name],
      rows,
      text: textFor(
        faker,
        `${capitalized(measure.phrase)} ${where}, ${firstYear} to ${lastYear}`,
        `${measure.name}, ${firstYear}–${lastYear}`,
        measure,
        kind,
      ),
      roles: {
        labels: ['Year'],
        values: [measure.name],
        ...(single ? {} : { groupBy: [places.heading] }),
      },
      values: [{ heading: measure.name, style: measure.style, decimals: measure.decimals }],
    },
    missing,
  );
}

/** What shapes a ranking of places by one measure. */
export interface RankingOptions extends TableOptions {
  measure?: MeasureName;
  entities?: EntityKind;
  /** How many places, 10 unless pinned. */
  count?: number;
  entityNames?: readonly string[];
  /** `'descending'` (largest first) unless pinned. */
  order?: 'descending' | 'ascending' | 'unsorted';
}

/**
 * Places ranked by one measure in one year: a heading and a value per row, largest first by
 * default, as a reporter would sort it for a bar chart.
 * @throws {RangeError} When more places are asked for than exist.
 */
export function rankingTable(options: RankingOptions = {}): GeneratedTable {
  const {
    seed = DEFAULT_SEED,
    entities: kind = 'states',
    count = 10,
    order = 'descending',
  } = options;
  const faker = fakerFor(seed, 'ranking');
  const measureName =
    options.measure ?? faker.helpers.arrayElement(Object.keys(MEASURES) as MeasureName[]);
  const measure = MEASURES[measureName];
  const places = pickEntities(faker, kind, count, options.entityNames);
  const rows = places.names.map((name) => ({
    [places.heading]: name,
    [measure.name]: rounded(startValue(faker, measure), measure.decimals),
  }));
  if (order !== 'unsorted') {
    const sign = order === 'descending' ? -1 : 1;
    rows.sort((a, b) => sign * ((a[measure.name] as number) - (b[measure.name] as number)));
  }
  return finishTable(
    faker,
    {
      kind: 'ranking',
      columns: [places.heading, measure.name],
      rows,
      text: textFor(
        faker,
        `${capitalized(measure.phrase)}, ${places.names.length} ${places.heading === 'State' ? 'states' : 'countries'} ranked`,
        `${measure.name} in ${LATEST_YEAR}`,
        measure,
        kind,
      ),
      roles: { labels: [places.heading], values: [measure.name] },
      values: [{ heading: measure.name, style: measure.style, decimals: measure.decimals }],
    },
    options.missing,
  );
}

/** The groups a breakdown splits each place into. */
export const BREAKDOWN_GROUPS = ['Agriculture', 'Industry', 'Services'] as const;

/** What shapes a breakdown of each place into groups. */
export interface BreakdownOptions extends TableOptions {
  entities?: EntityKind;
  /** How many places, 6 unless pinned. */
  count?: number;
  entityNames?: readonly string[];
}

/**
 * Each place split into Agriculture, Industry and Services as shares that add up to 100, one row
 * per place and group: the shape of a stacked or grouped bar.
 * @throws {RangeError} When more places are asked for than exist.
 */
export function breakdownTable(options: BreakdownOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, entities: kind = 'countries', count = 6 } = options;
  const faker = fakerFor(seed, 'breakdown');
  const places = pickEntities(faker, kind, count, options.entityNames);
  const heading = 'Share of output (%)';
  const rows = places.names.flatMap((name) => {
    const agriculture = faker.number.float({ min: 1, max: 14, fractionDigits: 1 });
    const industry = faker.number.float({ min: 18, max: 38, fractionDigits: 1 });
    const shares = [agriculture, industry, rounded(100 - agriculture - industry, 1)];
    return BREAKDOWN_GROUPS.map((group, index) => ({
      [places.heading]: name,
      Sector: group,
      [heading]: shares[index],
    }));
  });
  return finishTable(
    faker,
    {
      kind: 'breakdown',
      columns: [places.heading, 'Sector', heading],
      rows,
      text: {
        title: `How each ${places.heading.toLowerCase()}'s economy divides`,
        subtitle: `Share of economic output by sector, ${LATEST_YEAR}`,
        source: kind === 'states' ? 'Bureau of Economic Analysis' : 'World Bank',
        note: 'Shares add up to 100 percent for each place.',
        byline: faker.person.fullName(),
      },
      roles: { labels: [places.heading], values: [heading], groupBy: ['Sector'] },
      values: [{ heading, style: 'percent', decimals: 1 }],
    },
    options.missing,
  );
}

/** What shapes a table of one measure at two points in time. */
export interface RangeOptions extends TableOptions {
  measure?: MeasureName;
  entities?: EntityKind;
  /** How many places, 8 unless pinned. */
  count?: number;
  entityNames?: readonly string[];
  /** The first year, 2000 unless pinned. */
  fromYear?: number;
  /** The second year, 2020 unless pinned. */
  toYear?: number;
}

/**
 * One measure for each place at two years, side by side in two columns, the shape of a range or
 * dumbbell chart. The later value follows the measure's drift from the earlier one.
 * @throws {RangeError} When more places are asked for than exist.
 */
export function rangeTable(options: RangeOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, entities: kind = 'countries', count = 8 } = options;
  const { fromYear = 2000, toYear = 2020 } = options;
  const faker = fakerFor(seed, 'range');
  const measureName = options.measure ?? 'lifeExpectancy';
  const measure = MEASURES[measureName];
  const places = pickEntities(faker, kind, count, options.entityNames);
  const [start, end] = [`${measure.name} ${fromYear}`, `${measure.name} ${toYear}`];
  const rows = places.names.map((name) => {
    const first = startValue(faker, measure);
    const growth =
      (1 + measure.drift * faker.number.float({ min: 0.6, max: 1.8 })) ** (toYear - fromYear);
    const last = Math.min(measure.ceiling ?? measure.high * 1.6, first * growth);
    return {
      [places.heading]: name,
      [start]: rounded(first, measure.decimals),
      [end]: rounded(last, measure.decimals),
    };
  });
  return finishTable(
    faker,
    {
      kind: 'range',
      columns: [places.heading, start, end],
      rows,
      text: textFor(
        faker,
        `${capitalized(measure.phrase)}, ${fromYear} and ${toYear}`,
        `${measure.name} in ${fromYear} and ${toYear}`,
        measure,
        kind,
      ),
      roles: { labels: [places.heading], values: [start], end: [end] },
      values: [
        { heading: start, style: measure.style, decimals: measure.decimals },
        { heading: end, style: measure.style, decimals: measure.decimals },
      ],
    },
    options.missing,
  );
}

/** What shapes a table of countries with several measures each. */
export interface ScatterOptions extends TableOptions {
  /** How many countries, 24 unless pinned. */
  count?: number;
}

/**
 * Countries with their region, income, life expectancy and population: two measures to plot
 * against each other, a size and a grouping, and also a table with text and number columns.
 * Values vary around each country's real order of magnitude.
 * @throws {RangeError} When more countries are asked for than exist.
 */
export function scatterTable(options: ScatterOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, count = 24 } = options;
  const faker = fakerFor(seed, 'scatter');
  if (count > COUNTRY_PLACES.length)
    throw new RangeError(`Only ${COUNTRY_PLACES.length} countries are available, not ${count}.`);
  const income = 'GDP per person ($ thousands)';
  const life = 'Life expectancy (years)';
  const people = 'Population (millions)';
  const rows = faker.helpers.arrayElements(COUNTRY_PLACES, count).map((country) => ({
    Country: country.name,
    Region: country.region,
    [income]: rounded(country.gdpPerCapita * faker.number.float({ min: 0.9, max: 1.1 }), 1),
    [life]: rounded(country.lifeExpectancy + faker.number.float({ min: -1.5, max: 1.5 }), 1),
    [people]: rounded(country.population * faker.number.float({ min: 0.95, max: 1.05 }), 1),
  }));
  return finishTable(
    faker,
    {
      kind: 'scatter',
      columns: ['Country', 'Region', income, life, people],
      rows,
      text: {
        title: 'Richer countries live longer, up to a point',
        subtitle: `Income and life expectancy in ${count} countries, ${LATEST_YEAR}`,
        source: 'World Bank, World Development Indicators',
        note: 'Bubble size shows population.',
        byline: faker.person.fullName(),
      },
      roles: { x: [income], y: [life], size: [people], groupBy: ['Region'], labels: ['Country'] },
      values: [
        { heading: income, style: 'number', decimals: 1 },
        { heading: life, style: 'number', decimals: 1 },
        { heading: people, style: 'number', decimals: 1 },
      ],
    },
    options.missing,
  );
}
