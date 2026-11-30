/**
 * Range selection math for the Data grid, over view indexes only: a range's bounds, moving or
 * extending its focus with the keyboard, select all, and whether a cell is inside. Pure, so it is
 * unit-tested apart from React Aria, which keeps focus and virtualization.
 */

import type { CellAddress, CellRange, GridSize } from './types';

/** The keys that move the active cell: arrows by one, Home and End to the row's ends, pages by `page` rows. */
export type NavigationKey =
  | 'ArrowUp'
  | 'ArrowDown'
  | 'ArrowLeft'
  | 'ArrowRight'
  | 'Home'
  | 'End'
  | 'PageUp'
  | 'PageDown';

/** The grid's size with how many rows one page moves. */
type PagedSize = GridSize & { page: number };

/**
 * The inclusive rows and columns `range` covers, whichever way it was drawn.
 * @throws Never.
 */
export function bounds({ anchor, focus }: CellRange): {
  top: number;
  left: number;
  bottom: number;
  right: number;
} {
  return {
    top: Math.min(anchor.row, focus.row),
    left: Math.min(anchor.column, focus.column),
    bottom: Math.max(anchor.row, focus.row),
    right: Math.max(anchor.column, focus.column),
  };
}

function clamp(value: number, last: number): number {
  return Math.max(0, Math.min(value, last));
}

/** Where `key` takes the cell `from`, before clamping to the grid. */
function stepped(from: CellAddress, key: NavigationKey, size: PagedSize): CellAddress {
  const { row, column } = from;
  switch (key) {
    case 'ArrowUp':
      return { row: row - 1, column };
    case 'ArrowDown':
      return { row: row + 1, column };
    case 'ArrowLeft':
      return { row, column: column - 1 };
    case 'ArrowRight':
      return { row, column: column + 1 };
    case 'Home':
      return { row, column: 0 };
    case 'End':
      return { row, column: size.columns - 1 };
    case 'PageUp':
      return { row: row - size.page, column };
    case 'PageDown':
      return { row: row + size.page, column };
  }
}

/**
 * The range after `key`: the focus moves, clamped to the grid's edges, and the anchor follows it
 * unless `extend` (Shift) is held. Page Up and Page Down move by `size.page`, the rows visible.
 * @throws Never.
 */
export function moveFocus(
  range: CellRange,
  key: NavigationKey,
  extend: boolean,
  size: PagedSize,
): CellRange {
  const next = stepped(range.focus, key, size);
  const focus = {
    row: clamp(next.row, size.rows - 1),
    column: clamp(next.column, size.columns - 1),
  };
  return { anchor: extend ? range.anchor : focus, focus };
}

/**
 * The range over every cell of a grid of `size`, anchored at the top left.
 * @throws Never.
 */
export function selectAll(size: GridSize): CellRange {
  return {
    anchor: { row: 0, column: 0 },
    focus: { row: size.rows - 1, column: size.columns - 1 },
  };
}

/**
 * Whether `cell` is inside `range`.
 * @throws Never.
 */
export function contains(range: CellRange, cell: CellAddress): boolean {
  const { top, left, bottom, right } = bounds(range);
  return cell.row >= top && cell.row <= bottom && cell.column >= left && cell.column <= right;
}

/**
 * `range` with both ends moved inside a grid of `size`, for a selection drawn before rows or
 * columns were deleted; null when the grid has no cells.
 * @throws Never.
 */
export function clampRange(range: CellRange, size: GridSize): CellRange | null {
  if (size.rows === 0 || size.columns === 0) return null;
  const inside = ({ row, column }: CellAddress) => ({
    row: clamp(row, size.rows - 1),
    column: clamp(column, size.columns - 1),
  });
  return { anchor: inside(range.anchor), focus: inside(range.focus) };
}
