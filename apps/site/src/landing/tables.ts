/**
 * The tables section's data: the world energy table it draws (one row per
 * source, with an inline bar in the 2024 column), the order the table starts
 * in and ends in, the pointer's script, and the words beside it. The island
 * and the server render build both states from these, so they can't drift apart.
 */
import type { SortState, TableSpec } from '@opendata-ai/openchart-core';
import { click, type DemoStep, settle, type } from '../components/shared/demo-pointer';
import { OPENDATA_SOURCE, worldEnergyShare } from './opendata';

/** What the pointer types into the table's search. */
export const TABLE_SEARCH = 'a';

/** The column the pointer sorts by, and its header. */
export const SORT_COLUMN = { key: 'share2024', label: '2024' };

/** The order the table starts in: by source, A to Z. */
export const START_SORT: SortState = { column: 'source', direction: 'asc' };

/** The order after the pointer's one click on the 2024 header (OpenChart sorts a new column ascending first). */
export const END_SORT: SortState = { column: SORT_COLUMN.key, direction: 'asc' };

/** The table's source line, linked as the other figures' are. */
export const TABLES_SOURCE = {
  label: OPENDATA_SOURCE,
  url: 'https://tryopendata.ai/datasets/eia/electricity-generation',
};

/** The section's words. */
export const tablesCopy = {
  lede: 'Readers search the rows and sort by any column. The 2024 column draws each share as a bar.',
};

/** The accessible names of the table's controls, as OpenChart labels them. */
export const tableControlName = {
  search: 'Search table',
  sort: (label: string) => `Sort by ${label}`,
};

/** One row of the table: a source's share of world primary energy, in percent. */
export type EnergyRow = { source: string; share2015: number; share2024: number; change: number };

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
  return { source, share2015, share2024, change: Math.round((share2024 - share2015) * 10) / 10 };
});

/** The table OpenChart draws, in the order `sort` gives it. */
export function energyTable(sort: SortState): TableSpec {
  return {
    type: 'table',
    data: ENERGY_ROWS.map((row) => ({ ...row })),
    rowKey: 'source',
    columns: [
      { key: 'source', label: 'Source' },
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
 * The beat, once the table has drawn: type "a" into the search (each letter
 * is one input event, as a reader's typing is), wait for the rows to filter,
 * then click the 2024 header and let them re-sort.
 */
export const TABLES_SCRIPT: readonly DemoStep[] = [
  settle(),
  type({ role: 'searchbox', name: tableControlName.search }, TABLE_SEARCH),
  settle(),
  click({ role: 'button', name: tableControlName.sort(SORT_COLUMN.label) }),
  settle(),
];
