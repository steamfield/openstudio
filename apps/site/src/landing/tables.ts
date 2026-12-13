/**
 * The tables section's data: the world energy table it draws (one row per
 * source and its kind, with an inline bar in the 2024 column), the order the
 * table starts in and ends in, the pointer's script, and the words beside it.
 * The island and the server render build both states from these, so they
 * can't drift apart.
 */
import type { SortState, TableSpec } from '@opendata-ai/openchart-core';
import type { ChartSizes } from '../demo/authoring';
import { click, type DemoStep, settle, type } from '../demo/authoring';
import { OPENDATA_DATASET_URL, OPENDATA_SOURCE, worldEnergyShare } from './opendata';

/** What the pointer types into the table's search: it matches the Kind column's fossil rows. */
export const TABLE_SEARCH = 'fossil';

/** The column the pointer sorts by, and its header. */
export const SORT_COLUMN = { key: 'share2024', label: '2024' };

/** The order the table starts in: by source, A to Z. */
export const START_SORT: SortState = { column: 'source', direction: 'asc' };

/**
 * The order the table ends in: by 2024, high to low, as the pointer's two
 * clicks on the 2024 header leave it (OpenChart sorts a new column ascending
 * first). The loaded table has this order in its spec alone, so a reader's
 * first click on the header sorts it the other way.
 */
export const END_SORT: SortState = { column: SORT_COLUMN.key, direction: 'desc' };

/**
 * How tall the live table draws as it loads, on a phone and at 1280px. The
 * still is shorter (the static renderer draws no search box and truncates
 * cells a phone wraps), so the still's box reserves this much.
 */
export const TABLE_SIZES: ChartSizes = { drawn: { narrow: 542, wide: 486 } };

/** The table's source line, linked as the other figures' are. */
export const TABLES_SOURCE = {
  label: OPENDATA_SOURCE,
  url: OPENDATA_DATASET_URL,
};

/** The section's words. */
export const tablesCopy = {
  lede: 'Which energy source gained the most ground? Sort by the change in share, or search for “fossil” to compare oil, coal and gas.',
};

/** The accessible names of the table's controls, as OpenChart labels them. */
export const tableControlName = {
  search: 'Search table',
  sort: (label: string) => `Sort by ${label}`,
};

/** Whether a source burns fossil fuel. */
export type EnergyKind = 'Fossil' | 'Low-carbon';

/** One row of the table: a source, its kind, and its share of world primary energy, in percent. */
export type EnergyRow = {
  source: string;
  kind: EnergyKind;
  share2015: number;
  share2024: number;
  change: number;
};

/** The kind of each source the stored rows name. */
const KIND_OF: Readonly<Record<string, EnergyKind>> = {
  Coal: 'Fossil',
  Oil: 'Fossil',
  Gas: 'Fossil',
  Nuclear: 'Low-carbon',
  Renewables: 'Low-carbon',
};

/** The kind of `source`. */
function kindOf(source: string): EnergyKind {
  const kind = KIND_OF[source];
  if (!kind) throw new Error(`The energy table has no kind for the source ${source}.`);
  return kind;
}

/** A source's share in `year`, from the stored OpenData rows. */
function shareIn(source: string, year: number): number {
  const row = worldEnergyShare.find((entry) => entry.source === source && entry.year === year);
  if (!row) throw new Error(`The stored energy rows have no ${year} share for ${source}.`);
  return row.share;
}

/** The table's rows, one per source, in the dataset's order. */
export const ENERGY_ROWS: readonly EnergyRow[] = [
  ...new Set(worldEnergyShare.map((entry) => entry.source)),
].map((source) => {
  const share2015 = shareIn(source, 2015);
  const share2024 = shareIn(source, 2024);
  // Rounded to the data's own one decimal, so 23.6 - 23 reads 0.6, not 0.6000000000000014.
  const change = Math.round((share2024 - share2015) * 10) / 10;
  return { source, kind: kindOf(source), share2015, share2024, change };
});

/** The table OpenChart draws, in the order `sort` gives it. */
export function energyTable(sort: SortState): TableSpec {
  return {
    type: 'table',
    data: ENERGY_ROWS.map((row) => ({ ...row })),
    rowKey: 'source',
    columns: [
      { key: 'source', label: 'Source' },
      { key: 'kind', label: 'Kind' },
      { key: 'share2015', label: '2015', format: '.1f' },
      // A fixed scale, so the bars keep their lengths when the search hides the largest row.
      { key: SORT_COLUMN.key, label: SORT_COLUMN.label, format: '.1f', bar: { maxValue: 40 } },
      { key: 'change', label: 'Change', format: '+.1f' },
    ],
    fields: {
      share2015: { label: 'Share in 2015', unit: '%' },
      share2024: { label: 'Share in 2024', unit: '%' },
      change: { label: 'Change since 2015', unit: 'percentage points' },
    },
    search: true,
    sort,
    mobileLayout: 'scroll',
    animation: { enter: { stagger: { delay: 70 } } },
    chrome: {
      title: 'Fossil fuels still supply four-fifths of the world’s energy',
      subtitle: 'Share of world primary energy by source, % · change in percentage points',
      source: OPENDATA_SOURCE,
    },
  };
}

/**
 * The beat, once the table has drawn: type "fossil" into the search (each
 * letter is one input event, as a reader's typing is), wait for the rows to
 * filter, then click the 2024 header twice, low to high and then high to low.
 */
export const TABLES_SCRIPT: readonly DemoStep[] = [
  settle(),
  type({ role: 'searchbox', name: tableControlName.search }, TABLE_SEARCH, { caption: 'Search' }),
  settle(),
  click({ role: 'button', name: tableControlName.sort(SORT_COLUMN.label) }),
  settle(),
  click({ role: 'button', name: tableControlName.sort(SORT_COLUMN.label) }),
  settle(),
];

/** Registry metadata; landing scripts have one implicit chapter. */
export const tablesMeta = { title: 'Search and sort a table', chapters: [] };
