/**
 * Range selection math for the Data grid, over view indexes only: a range's bounds, moving or
 * extending its focus with the keyboard, select all, and whether a cell is inside. Pure, so it is
 * unit-tested apart from React Aria, which keeps focus and virtualization. Lane 3/a implements it.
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

/**
 * The inclusive rows and columns `range` covers, whichever way it was drawn.
 * @throws {Error} "not implemented" until lane 3/a.
 */
export function bounds(_range: CellRange): {
  top: number;
  left: number;
  bottom: number;
  right: number;
} {
  throw new Error('not implemented: bounds (lane 3/a)');
}

/**
 * The range after `key`: the focus moves, clamped to the grid's edges, and the anchor follows it
 * unless `extend` (Shift) is held. Page Up and Page Down move by `size.page`, the rows visible.
 * @throws {Error} "not implemented" until lane 3/a.
 */
export function moveFocus(
  _range: CellRange,
  _key: NavigationKey,
  _extend: boolean,
  _size: GridSize & { page: number },
): CellRange {
  throw new Error('not implemented: moveFocus (lane 3/a)');
}

/**
 * The range over every cell of a grid of `size`, anchored at the top left.
 * @throws {Error} "not implemented" until lane 3/a.
 */
export function selectAll(_size: GridSize): CellRange {
  throw new Error('not implemented: selectAll (lane 3/a)');
}

/**
 * Whether `cell` is inside `range`.
 * @throws {Error} "not implemented" until lane 3/a.
 */
export function contains(_range: CellRange, _cell: CellAddress): boolean {
  throw new Error('not implemented: contains (lane 3/a)');
}
