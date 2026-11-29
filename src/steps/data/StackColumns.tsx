/**
 * The table bar's "Stack columns into series" control: a button that opens the dialog "Stack
 * columns into series", which edits the recipe's Data-owned stack (prefilled with its columns and
 * names) or adds one, through `recipe.stack`.
 *
 * The dialog, as `stackColumns` in `src/test/recipe-controls.ts` drives it: a group "Columns to
 * stack" with one checkbox per source column, labelled with the column; text fields "Name column" (the
 * key, such as "company") and "Value column" (such as "revenue"); and the buttons "Stack columns"
 * and "Cancel". A refusal stays on the dialog's error line. Lane 4/b builds it.
 */

import type { JSX } from 'react';

/**
 * Nothing yet; lane 4/b renders the "Stack columns into series" button and its dialog.
 * @throws Never.
 */
export function StackColumns(): JSX.Element | null {
  return null;
}
