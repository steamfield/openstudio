/**
 * The notices above the Data grid about how columns are read, computed from the current source
 * values on every render (nothing about detection is stored). Lane 2/b fills it in: a mixed-column
 * notice for a text column most of whose values read as one format ("Rate is read as text. 9 of
 * 10 values look like numbers. Row 6 holds “8.1*”. A chart cannot use this column for values
 * until it is a number.", with "Go to row 6" and "Read as number, leave row 6 empty"), and the
 * ambiguous-date picker ("Dates in Day could be read two ways").
 */

import type { JSX } from 'react';

/**
 * The column notices, read from the editor through `useEditor()`: a region named "Column notices"
 * holding one notice per column that needs one, or nothing when no column does. "Go to row N"
 * dispatches `dataCellRevealed` with the row's identity value and the column; the reading
 * choices apply `data.setColumnType`.
 * @throws Never.
 */
export function ColumnNotices(): JSX.Element | null {
  return null;
}
