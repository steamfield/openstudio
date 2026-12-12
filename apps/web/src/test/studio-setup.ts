/**
 * A realistic starting point for `renderStudio`: a library of several generated charts, house
 * themes, and one chart open at a step and tab. Each chart comes from the chart layer in
 * `@openstudio/core/test/generate/charts`, so every project is one the editor could have made.
 */
import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import type { StudioProject } from '@openstudio/core/project';
import {
  type ChartFixture,
  type ChartOptions,
  chartFixture,
} from '@openstudio/core/test/generate/charts';
import { MEASURE_NAMES } from '@openstudio/core/test/generate/measures';
import { DEFAULT_SEED } from '@openstudio/core/test/generate/seed';
import { themeFixture } from '@openstudio/core/test/generate/themes';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { VisualizeTab } from '../app/routes';
import type { renderStudio } from './studio';

/** The editor step to open, and for Visualize the tab. */
export type StudioStep =
  | { name: 'data' }
  | { name: 'publish' }
  | { name: 'visualize'; tab: VisualizeTab };

/** What a test can pin about the editor's starting state. Anything left out is generated. */
export interface StudioSetupOptions {
  /** The seed for every chart and theme; each is given a seed of its own from it. */
  seed?: number;
  /** The chart that opens: a type, or a type with options to pin its title, rows and more. Line unless pinned. */
  open?: GalleryTypeId | { type: GalleryTypeId; options?: ChartOptions };
  /** The step and tab it opens at; Visualize, Refine unless pinned. */
  step?: StudioStep;
  /** Other charts in the library: a count of charts of mixed types, or the types to make. Three unless pinned. */
  library?: number | readonly GalleryTypeId[];
  /** House themes in the theme store: a count, none unless pinned. The first is the default for new charts. */
  themes?: number;
  /** Use a local-mode server and folder instead of browser storage. */
  store?: 'local';
}

/** A generated starting state with the pieces it was made from. */
export interface StudioSetup {
  /** The argument for `renderStudio`. */
  options: NonNullable<Parameters<typeof renderStudio>[0]>;
  open: ChartFixture;
  library: ChartFixture[];
  themes: StudioTheme[];
}

/** The types a library holds unless a test names them, in an order that mixes chart families. */
const LIBRARY_TYPES: readonly GalleryTypeId[] = [
  'bar',
  'column',
  'pie',
  'area',
  'histogram',
  'point',
];

function hashOf(step: StudioStep): string {
  return step.name === 'visualize' ? `#/visualize/${step.tab}` : `#/${step.name}`;
}

/**
 * The library's charts: one per entry, each with its own seed and measure so titles differ.
 * @throws {RangeError} When two charts end up with the same title, which a test could not tell
 * apart by their text.
 */
function libraryCharts(seed: number, library: number | readonly GalleryTypeId[]): ChartFixture[] {
  const types =
    typeof library === 'number'
      ? Array.from({ length: library }, (_, index) => LIBRARY_TYPES[index % LIBRARY_TYPES.length])
      : library;
  const charts = types.map((type, index) =>
    chartFixture(type, {
      seed: seed + index + 1,
      measure: MEASURE_NAMES[(index + 1) % MEASURE_NAMES.length],
    }),
  );
  const titles = charts.map(({ project }) => String(project.spec.chrome?.title));
  const duplicate = titles.find((title, index) => titles.indexOf(title) !== index);
  if (duplicate !== undefined)
    throw new RangeError(
      `Two library charts are titled "${duplicate}". Pass \`library\` types that differ, or fewer charts.`,
    );
  return charts;
}

/**
 * A full `renderStudio` setup. Call `renderStudio(studioSetup(...).options)`, or use the pieces to
 * assert on what was seeded.
 * @throws {Error} When a chart's steps are refused, naming the operation.
 * @example const { options, library } = studioSetup({ open: 'choropleth', step: { name: 'data' } });
 */
export function studioSetup(setup: StudioSetupOptions = {}): StudioSetup {
  const { seed = DEFAULT_SEED, library = 3, themes: themeCount = 0, step, store } = setup;
  const open =
    typeof setup.open === 'string' || setup.open === undefined
      ? { type: setup.open ?? 'line', options: {} }
      : { type: setup.open.type, options: setup.open.options ?? {} };
  const opened = chartFixture(open.type, { seed, ...open.options });
  const others = libraryCharts(seed, library);
  const themes = Array.from({ length: themeCount }, (_, index) =>
    themeFixture({ seed: seed + index }),
  );
  const charts: StudioProject[] = others.map(({ project }) => project);
  return {
    options: {
      project: opened.project,
      charts,
      ...(step ? { hash: hashOf(step) } : {}),
      ...(themes.length ? { themes: { stored: themes, defaultId: themes[0].id } } : {}),
      ...(store ? { store } : {}),
    },
    open: opened,
    library: others,
    themes,
  };
}
