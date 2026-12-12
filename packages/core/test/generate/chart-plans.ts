/**
 * Which table each chart type is drawn from, and how many rows it has unless a test pins them. A
 * line chart gets a measure over years for several places, a bar chart a ranking, a choropleth a
 * value for every state.
 */
import type { GalleryTypeId } from '../../src/chart-types/types';
import type { BundledGeographyId } from '../../src/geography/types';
import type { MeasureName } from './measures';
import type { GeneratedTable } from './table-core';
import { budgetTable, distributionTable, pollTable } from './tables-parts';
import { citiesTable, placesTable } from './tables-places';
import {
  breakdownTable,
  rangeTable,
  rankingTable,
  scatterTable,
  timeSeriesTable,
} from './tables-series';

/** What a plan needs from the chart options. */
export interface PlanRequest {
  seed: number;
  /** The exact row count asked for, or undefined for the type's usual size. */
  rows: number | undefined;
  /** Series in a multi-series chart; the type's usual number unless pinned. */
  series: number | undefined;
  measure: MeasureName | undefined;
  missing: number;
  /** The boundary set a map is drawn on. */
  geography: BundledGeographyId | undefined;
}

/** How one chart type gets its table. */
export interface ChartPlan {
  table(request: PlanRequest): GeneratedTable;
  /** The boundary set a map type is drawn on unless pinned. */
  geography?: BundledGeographyId;
}

/**
 * Splits `rows` into `series` equal runs of years.
 * @throws {RangeError} When `rows` does not divide evenly, since a long table has the same number
 * of rows for every series.
 */
function yearsFor(rows: number, series: number, type: string): number {
  if (rows % series !== 0)
    throw new RangeError(
      `A ${type} chart with ${series} series needs a row count that is a multiple of ${series}, not ${rows}. Pass \`series\` to change the number of series.`,
    );
  return rows / series;
}

function overYears(type: string, usualSeries: number, usualRows: number): ChartPlan {
  return {
    table: ({ seed, rows = usualRows, series = usualSeries, measure, missing }) =>
      timeSeriesTable({
        seed,
        measure,
        missing,
        entityCount: series,
        yearCount: yearsFor(rows, series, type),
      }),
  };
}

function ranked(usualRows: number): ChartPlan {
  return {
    table: ({ seed, rows = usualRows, measure, missing }) =>
      rankingTable({ seed, measure, missing, count: rows }),
  };
}

function broken(usualPlaces: number, groups = 3): ChartPlan {
  return {
    table: ({ seed, rows = usualPlaces * groups, missing }) => {
      if (rows % groups !== 0)
        throw new RangeError(
          `A breakdown has ${groups} rows per place, so rows must be a multiple of ${groups}, not ${rows}.`,
        );
      return breakdownTable({ seed, missing, count: rows / groups });
    },
  };
}

function budgeted(usualRows: number): ChartPlan {
  return {
    table: ({ seed, rows = usualRows, missing }) => {
      if (rows % 2 !== 0)
        throw new RangeError(
          `A budget has 2 fiscal years per department, so rows must be even, not ${rows}.`,
        );
      return budgetTable({ seed, missing, departmentCount: rows / 2, yearCount: 2 });
    },
  };
}

function parts(usualRows: number, measure: 'support' | 'seats'): ChartPlan {
  return {
    table: ({ seed, rows = usualRows, missing }) =>
      pollTable({ seed, missing, optionCount: rows, measure }),
  };
}

/** The plan for every gallery chart type. */
export const CHART_PLANS: Record<GalleryTypeId, ChartPlan> = {
  bar: ranked(8),
  'stacked-bar': broken(6),
  'grouped-bar': budgeted(12),
  'split-bars': budgeted(12),
  lollipop: ranked(8),
  dot: ranked(8),
  range: {
    table: ({ seed, rows = 8, missing }) => rangeTable({ seed, missing, count: rows }),
  },
  column: overYears('column', 1, 8),
  'stacked-column': overYears('stacked-column', 3, 18),
  'grouped-column': overYears('grouped-column', 3, 18),
  line: overYears('line', 3, 30),
  area: overYears('area', 1, 12),
  'stacked-area': overYears('stacked-area', 3, 30),
  pie: parts(4, 'support'),
  donut: parts(4, 'support'),
  'election-donut': parts(5, 'seats'),
  histogram: {
    table: ({ seed, rows = 150, missing }) => distributionTable({ seed, missing, count: rows }),
  },
  point: {
    table: ({ seed, rows = 24, missing }) => scatterTable({ seed, missing, count: rows }),
  },
  table: {
    table: ({ seed, rows = 12, missing }) => scatterTable({ seed, missing, count: rows }),
  },
  choropleth: {
    geography: 'us-states',
    table: ({ seed, rows, measure, missing, geography = 'us-states' }) =>
      placesTable({
        seed,
        measure,
        missing,
        geography,
        ...(rows === undefined ? {} : { count: rows }),
      }),
  },
  symbolMap: {
    geography: 'us-states',
    table: ({ seed, rows = 12, missing }) => citiesTable({ seed, missing, count: rows }),
  },
};
