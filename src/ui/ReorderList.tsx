/**
 * ReorderList: React Aria's GridList with `useDragAndDrop`, a list whose rows reorder by pointer
 * drag and by keyboard drag. Rows are hairline-separated option rows with a `dots-six-vertical`
 * drag handle; the dragged row takes the `panel` fill and the drop target is a 2px `accent` rule.
 * Knows nothing about what the rows hold.
 */

import type { JSX, ReactNode } from 'react';

/** Props for {@link ReorderList}. */
export interface ReorderListProps<T> {
  /** The list's accessible name, such as "Columns". */
  label: string;
  /** The rows, in order. */
  items: readonly T[];
  /** A stable key for a row. */
  getKey: (item: T) => string;
  /** Whether a row can be dragged; rows that cannot also take no drop below them. Defaults to all. */
  isDraggable?: (item: T) => boolean;
  /** Called once per completed move with the row's old and new index in `items`. */
  onReorder: (from: number, to: number) => void;
  /** A row's content, after the drag handle. */
  children: (item: T) => ReactNode;
}

/** A list of rows the reader reorders by pointer or keyboard drag. */
export function ReorderList<T>(_props: ReorderListProps<T>): JSX.Element {
  throw new Error('not implemented');
}
