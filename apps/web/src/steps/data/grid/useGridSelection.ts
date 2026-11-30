/**
 * The Data grid's selected range as React state, and the pointer, focus and keyboard handlers
 * that change it. A press selects its cell and Shift+press extends the range; arrows, Home, End,
 * the page keys and Tab move the active cell through `selection.ts` and then focus it, so React
 * Aria keeps focus and virtualization; Cmd/Ctrl+A selects all and Delete clears the range.
 */

import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { cellAddress, type GridKeyAction, gridKeyAction } from '../grid';
import { clearCall } from './clipboard';
import { focusWhenRendered, pageRows } from './focusCell';
import { CELL_EDITOR_SELECTOR } from './GridCell';
import { clampRange, moveFocus, selectAll } from './selection';
import type { CellAddress, CellRange, DataGridProps, GridColumn } from './types';

/**
 * `value` in a ref updated after each render, for callbacks that must keep one identity.
 * @throws Never.
 */
export function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  return latest;
}
/** The selected range in state for rendering, mirrored in a ref that handlers read and write at once. */
function useRange() {
  const [range, setRange] = useState<CellRange | null>(null);
  const current = useRef<CellRange | null>(null);
  const select = useCallback((next: CellRange) => {
    current.current = next;
    setRange(next);
  }, []);
  return { range, current, select };
}

/** The range state, its ref and the setter that updates both. */
export type GridRange = ReturnType<typeof useRange>;

function single(at: CellAddress): CellRange {
  return { anchor: at, focus: at };
}

function sameCell(a: CellAddress | undefined, b: CellAddress): boolean {
  return a?.row === b.row && a.column === b.column;
}

/**
 * Selection by pointer and by focus: a press selects its cell, Shift+press extends the range to
 * it, and focus arriving on a cell from elsewhere (Tab, "Go to row") selects that cell. The press
 * runs in the capture phase, before React Aria focuses the cell, so the focus that follows
 * matches the range and leaves it alone.
 */
function usePointerSelection(
  columns: RefObject<readonly GridColumn[]>,
  { current, select }: GridRange,
) {
  const onPointerDownCapture = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const at = cellAddress(event.target as Element, columns.current);
      if (!at) return;
      const anchor = event.shiftKey ? current.current?.anchor : undefined;
      select({ anchor: anchor ?? at, focus: at });
    },
    [columns, current, select],
  );
  const onFocus = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      const at = cellAddress(event.target, columns.current);
      if (at && !sameCell(current.current?.focus, at)) select(single(at));
    },
    [columns, current, select],
  );
  return { onPointerDownCapture, onFocus };
}

/**
 * The grid's keys, seen before React Aria's. In a cell's text field arrow keys stay there. On a
 * cell, `gridKeyAction` decides: moves go through `moveFocus` and then focus the new active cell,
 * Cmd/Ctrl+A selects every cell, Delete clears the range in one `data.setCells` call, and Enter,
 * F2 or a typed character opens the editor.
 */
function useGridKeys(
  grid: RefObject<HTMLElement | null>,
  latest: RefObject<DataGridProps>,
  { current, select }: GridRange,
  open: (cell: HTMLElement, typed?: string) => boolean,
) {
  const run = (action: GridKeyAction, cell: HTMLElement, at: CellAddress): boolean => {
    const { rows, columns, onApply } = latest.current;
    const size = { rows: rows.length, columns: columns.length };
    const range = current.current;
    const from = range && sameCell(range.focus, at) ? range : single(at);
    switch (action.kind) {
      case 'edit':
        return open(cell, action.typed);
      case 'selectAll':
        select(selectAll(size));
        return true;
      case 'clear': {
        const cleared = clampRange(from, size);
        if (cleared) onApply(clearCall(cleared, columns));
        return true;
      }
      case 'move': {
        if (!grid.current) return false;
        const page = pageRows(grid.current);
        const next = moveFocus(from, action.key, action.extend, { ...size, page });
        select(next);
        focusWhenRendered(grid.current, next.focus, columns[next.focus.column].key);
        return true;
      }
    }
  };
  const runLatest = useLatest(run);
  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const target = event.target as HTMLElement;
      if (target.closest(CELL_EDITOR_SELECTOR)) {
        if (event.key.startsWith('Arrow')) event.stopPropagation();
        return;
      }
      const at = cellAddress(target, latest.current.columns);
      if (!at || target.getAttribute('role') !== 'gridcell') return;
      const lastColumn = latest.current.columns.length - 1;
      const tabLeavesGrid = event.shiftKey ? at.column === 0 : at.column === lastColumn;
      const action = gridKeyAction(event, tabLeavesGrid);
      if (!action || !runLatest.current(action, target, at)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    [latest, runLatest],
  );
}

/**
 * The selected range and every handler that changes it, for the grid's section element.
 * @throws Never.
 */
export function useGridSelection(
  grid: RefObject<HTMLElement | null>,
  props: DataGridProps,
  open: (cell: HTMLElement, typed?: string) => boolean,
) {
  const latest = useLatest(props);
  const latestColumns = useLatest(props.columns);
  const range = useRange();
  const onKeyDownCapture = useGridKeys(grid, latest, range, open);
  const pointer = usePointerSelection(latestColumns, range);
  return { range, handlers: { onKeyDownCapture, ...pointer } };
}
