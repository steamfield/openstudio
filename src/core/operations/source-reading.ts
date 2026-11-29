/**
 * `data.setHeaderRow` and `data.transpose`: reading the source's cells as written again with the
 * first row as data or as the header, and with rows and columns swapped. Both rename every
 * column, so when the chart reads a column the new headings lack they pick its fields again (with
 * the notice "The chart's fields were chosen again for the new headings."). Lane 4/d defines
 * them; the list is registered already.
 */

import type { AnyOperationDef } from './types';

/**
 * A `data.setHeaderRow` input. Labels: "Use the first row as the header", "Read the first row as
 * data". Refusals: on, with a first row that has empty or repeated values (the heading
 * sentence); a recipe step that reads a column the new headings lack (that step's sentence from
 * `data.deleteColumn`).
 */
export interface SetHeaderRowInput {
  on: boolean;
}

/**
 * A `data.transpose` input, which is empty. Label: "Swap rows and columns". Refusals: over 1,000
 * rows ("Swapping would make 4,800 columns. Studio swaps tables of up to 1,000 rows."); a first
 * column with empty or repeated values (the heading sentence); a recipe step on a column the new
 * headings lack.
 */
export type TransposeInput = Record<string, never>;

/** The source reading operations, in the registry through `AREA_OPERATIONS`. */
export const sourceReadingOperations: readonly AnyOperationDef[] = [];
