/**
 * GridList: React Aria's GridList with single selection, for rows that each need their own action
 * button (a listbox option may not hold interactive content). Rows are hairline-separated option
 * rows; a row's More button (`dots-three`) sits in its own cell and opens a menu. Knows nothing
 * about what the rows hold.
 */

import type { JSX, ReactNode } from 'react';

/** One item of a row's More menu. */
export interface GridListRowAction {
  label: string;
  onAction: () => void;
}

/** Props for {@link GridList}. @throws Never. */
export interface GridListProps<T extends { id: string; name: string }> {
  /** The list's visible label and accessible name, such as "Theme". */
  label: string;
  items: readonly T[];
  selectedKey: string | null;
  onSelectionChange: (key: string) => void;
  /** The row's content; its accessible name is the item's `name`. */
  renderRow: (item: T) => ReactNode;
  /** The row's More menu; no More button when absent or empty. Its label is "More for <name>". */
  rowMenu?: (item: T) => GridListRowAction[];
}

/** A single-selection list whose rows may each carry a More menu. */
export function GridList<T extends { id: string; name: string }>(
  _props: GridListProps<T>,
): JSX.Element {
  throw new Error('not implemented: lane 1/c');
}
