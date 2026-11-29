/**
 * The table bar's "Filter rows" control: a button that opens the dialog "Filter rows", which edits
 * the recipe's Data filter (prefilled with its conditions) or adds one, through `recipe.setFilter`.
 *
 * The dialog, as `filterRows` in `src/test/data-step.ts` drives it: one group per condition named
 * "Condition 1" onward, each with a "Column" select, a "Comparison" select (options "is", "is
 * not", "is greater than", "is at least", "is less than", "is at most", "is one of", "is empty",
 * "is not empty"), a "Value" text field for the one-value comparisons or a "Values" text area (one
 * value per line) for "is one of", and a "Remove condition" button while there is more than one;
 * an "Add condition" button; a "Match" radio group ("All conditions", "Any condition") once there
 * are two or more; and the buttons "Apply filter" and "Cancel". A refusal stays on the dialog's
 * error line. Lane 4/a builds it.
 */

import type { JSX } from 'react';

/**
 * Nothing yet; lane 4/a renders the "Filter rows" button and its dialog.
 * @throws Never.
 */
export function FilterRows(): JSX.Element | null {
  return null;
}
