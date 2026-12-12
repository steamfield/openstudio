/**
 * The things a newsroom charts, each with a believable range, a yearly drift and the source it
 * would credit. A table's numbers are drawn inside these ranges so a generated chart reads like a
 * real one: an unemployment rate stays between a few percent and the low teens, a median income
 * stays in the tens of thousands of dollars.
 */
import type { ValueStyle } from './table-core';

/** One measure the generator can chart. */
export interface Measure {
  /** The column heading, with its unit when the unit is not in the style. */
  name: string;
  style: ValueStyle;
  /** Decimal places the value is written with. */
  decimals: number;
  /** The range an entity's first-year value falls in. */
  low: number;
  high: number;
  /** The typical change per year as a fraction of the value; negative for a falling measure. */
  drift: number;
  /** The most the value may be: 100 for a percent, otherwise unbounded. */
  ceiling?: number;
  /** What the title calls it, lower case: "the unemployment rate". */
  phrase: string;
  /** The agency a US table credits. */
  usSource: string;
  /** The body a table of countries credits. */
  worldSource: string;
  /** A sentence a chart's notes might carry. */
  note: string;
}

const DEFINITIONS = {
  unemployment: {
    name: 'Unemployment rate',
    style: 'percent',
    decimals: 1,
    low: 2.8,
    high: 8.5,
    drift: -0.02,
    ceiling: 100,
    phrase: 'unemployment rate',
    usSource: 'Bureau of Labor Statistics',
    worldSource: 'International Labour Organization',
    note: 'Annual averages, not seasonally adjusted.',
  },
  income: {
    name: 'Median household income',
    style: 'currency',
    decimals: 0,
    low: 46_000,
    high: 98_000,
    drift: 0.03,
    phrase: 'median household income',
    usSource: 'Census Bureau, American Community Survey',
    worldSource: 'OECD',
    note: 'In dollars, not adjusted for inflation.',
  },
  housing: {
    name: 'Median home price',
    style: 'currency',
    decimals: 0,
    low: 160_000,
    high: 780_000,
    drift: 0.045,
    phrase: 'median home price',
    usSource: 'Zillow Home Value Index',
    worldSource: 'Global Property Guide',
    note: 'Typical value of homes in the middle price tier.',
  },
  turnout: {
    name: 'Voter turnout',
    style: 'percent',
    decimals: 1,
    low: 48,
    high: 77,
    drift: 0.004,
    ceiling: 100,
    phrase: 'voter turnout',
    usSource: 'Secretary of State election results',
    worldSource: 'International IDEA',
    note: 'Share of registered voters who cast a ballot.',
  },
  gasPrice: {
    name: 'Average gas price',
    style: 'currency',
    decimals: 2,
    low: 2.7,
    high: 4.9,
    drift: 0.02,
    phrase: 'average gas price per gallon',
    usSource: 'Energy Information Administration',
    worldSource: 'Global Petrol Prices',
    note: 'Regular unleaded, dollars per gallon.',
  },
  lifeExpectancy: {
    name: 'Life expectancy',
    style: 'number',
    decimals: 1,
    low: 70,
    high: 84,
    drift: 0.002,
    phrase: 'life expectancy at birth',
    usSource: 'Centers for Disease Control and Prevention',
    worldSource: 'World Health Organization',
    note: 'Years at birth.',
  },
  population: {
    name: 'Population',
    style: 'count',
    decimals: 0,
    low: 600_000,
    high: 9_000_000,
    drift: 0.008,
    phrase: 'population',
    usSource: 'Census Bureau, Population Estimates Program',
    worldSource: 'United Nations Population Division',
    note: 'Mid-year estimates.',
  },
} as const satisfies Record<string, Measure>;

/** The name of a measure in {@link MEASURES}. */
export type MeasureName = keyof typeof DEFINITIONS;

/** The measures, keyed by a short name a test can pin. */
export const MEASURES: Readonly<Record<MeasureName, Measure>> = DEFINITIONS;

/** Every measure name, in a fixed order. */
export const MEASURE_NAMES = Object.keys(MEASURES) as MeasureName[];
