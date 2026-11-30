/**
 * Moving focus to a Data grid cell that may not be rendered yet: the grid's fixed sizes, scrolling
 * the least distance that brings a cell into view, focusing it once the virtualizer renders it,
 * the rows one page key moves, and the editor's "Go to row" requests.
 */

import { type RefObject, useEffect } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import type { CellAddress, DataGridProps } from './types';

/** Fixed sizes, which the windowed layout needs up front: a control's height plus the cell's padding. */
export const ROW_HEIGHT = 32;
/** Room for `ColumnHeader`: the menu button and the format label line, plus the cell's padding. */
export const HEADING_HEIGHT = 72;
/** Every data column's width. */
export const COLUMN_WIDTH = 168;
/** The row number column's width. */
export const ROW_NUMBER_WIDTH = 56;
/** Frames to wait for a cell to render after scrolling to it. */
const REVEAL_FRAMES = 30;

/** Scrolls `grid` the least distance that brings the view cell inside its viewport. */
function scrollToCell(grid: HTMLElement, { row, column }: CellAddress): void {
  const top = row * ROW_HEIGHT;
  const rowsHeight = grid.clientHeight - HEADING_HEIGHT;
  if (top < grid.scrollTop) grid.scrollTop = top;
  else if (top + ROW_HEIGHT > grid.scrollTop + rowsHeight)
    grid.scrollTop = top + ROW_HEIGHT - rowsHeight;
  const left = column * COLUMN_WIDTH;
  const columnsWidth = grid.clientWidth - ROW_NUMBER_WIDTH;
  if (left < grid.scrollLeft) grid.scrollLeft = left;
  else if (left + COLUMN_WIDTH > grid.scrollLeft + columnsWidth)
    grid.scrollLeft = left + COLUMN_WIDTH - columnsWidth;
}

/**
 * Focuses the view cell in `grid`, scrolling to it first when it is not rendered and waiting up to
 * `REVEAL_FRAMES` frames for it, then calls `done`. Returns a function that stops waiting.
 * @throws Never.
 */
export function focusWhenRendered(
  grid: HTMLElement,
  at: CellAddress,
  columnKey: string,
  done: () => void = () => {},
): () => void {
  const selector = `[role="gridcell"][data-row="${at.row}"][data-column="${CSS.escape(columnKey)}"]`;
  let frame = 0;
  let tries = 0;
  const attempt = () => {
    const cell = grid.querySelector<HTMLElement>(selector);
    if (cell || tries === REVEAL_FRAMES) {
      cell?.focus();
      done();
      return;
    }
    if (tries++ === 0) scrollToCell(grid, at);
    frame = requestAnimationFrame(attempt);
  };
  attempt();
  return () => cancelAnimationFrame(frame);
}

/**
 * Honors the editor's `revealedCell` ("Go to row 7"): scrolls the grid to the row and column,
 * focuses the cell once it renders, then reports the request handled. A row no longer in the
 * source is handled without moving.
 * @throws Never.
 */
export function useRevealedCell(
  grid: RefObject<HTMLElement | null>,
  { rows, rowKey, columns }: DataGridProps,
): void {
  const { state, dispatch } = useEditor();
  const revealed = state.revealedCell;
  useEffect(() => {
    if (!revealed) return;
    const handled = () => dispatch({ type: 'dataCellRevealHandled' });
    const row = rowKey ? rows.findIndex((value) => String(value[rowKey]) === revealed.row) : -1;
    const column = columns.findIndex(({ key }) => key === revealed.column);
    if (row < 0 || column < 0 || !grid.current) return handled();
    return focusWhenRendered(grid.current, { row, column }, revealed.column, handled);
  }, [revealed, rows, rowKey, columns, grid, dispatch]);
}

/**
 * Rows one Page Up or Page Down moves: the body rows the grid's viewport shows.
 * @throws Never.
 */
export function pageRows(grid: HTMLElement): number {
  return Math.max(1, Math.floor((grid.clientHeight - HEADING_HEIGHT) / ROW_HEIGHT));
}
