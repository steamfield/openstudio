/**
 * The Data grid: the source rows in a React Aria `Table` inside a `Virtualizer` with a windowed
 * layout, so only the rows near the viewport are in the page. Each cell is a `gridcell` named
 * "<column>, row <n>" showing its value in the column's format. A press selects a cell and
 * Shift+press or Shift+arrow extends the range; arrows, Home, End, the page keys and Tab move the
 * active cell through `grid/selection.ts` and then focus it, so React Aria keeps focus and
 * virtualization. Enter, F2, double click or typing edits a cell; Delete clears the range; copy
 * and paste are TSV through `grid/clipboard.ts`. Every change is one `onApply` call.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import {
  type ClipboardEvent,
  type FocusEvent,
  type JSX,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Cell,
  Column,
  Row,
  Table,
  TableBody,
  TableHeader,
  Virtualizer,
} from 'react-aria-components';
import type { OperationCall } from '../../core/operations/types';
import { useEditor } from '../../editor/EditorProvider';
import { isTextEntry } from '../../shared/text-entry';
import { ColumnHeader } from './ColumnHeader';
import {
  cellAddress,
  cellName,
  type GridKeyAction,
  gridKeyAction,
  isEditable,
  shownText,
} from './grid';
import { clearCall, pasteCall, rangeText } from './grid/clipboard';
import {
  CELL_EDITOR_SELECTOR,
  CellContent,
  GridEditContext,
  type GridEditing,
  GridSelectionContext,
} from './grid/GridCell';
import { RowHeader } from './grid/RowMenu';
import { bounds, clampRange, contains, moveFocus, selectAll } from './grid/selection';
import type { CellAddress, CellRange, DataGridProps, GridColumn } from './grid/types';
import { WindowedTableLayout } from './grid/WindowedTableLayout';

/** Fixed sizes, which the windowed layout needs up front: a control's height plus the cell's padding. */
const ROW_HEIGHT = 32;
/** Room for `ColumnHeader`: the menu button, the format label and three sample values. */
const HEADING_HEIGHT = 136;
const COLUMN_WIDTH = 168;
const ROW_NUMBER_WIDTH = 56;
const LAYOUT = { rowHeight: ROW_HEIGHT, headingHeight: HEADING_HEIGHT, gap: 0 };
/** A number, so the row number column's id never equals a source column name. */
const ROW_NUMBER_COLUMN = -1;
/** Frames to wait for a cell to render after scrolling to it. */
const REVEAL_FRAMES = 30;

const HEADER_CLASS = 'border-r border-b border-line border-b-line-strong bg-panel p-2 text-left';
const CELL_CLASS =
  'flex h-full items-center border-r border-b border-line px-2 outline-none data-in-range:bg-accent-wash data-active:focus-ring-inset data-focused:focus-ring-inset';

/** One body row as React Aria caches it: kept while its row object and index stay the same. */
interface GridItem {
  /** The collection key: the identity value, or the index when the source has none. */
  id: string;
  rowId: string | undefined;
  index: number;
  row: DataRow;
  rowKey: string;
}

/** The body items, reusing each item whose row and index are unchanged so React Aria keeps it. */
function useGridItems(rows: readonly DataRow[], rowKey: string): GridItem[] {
  const cache = useRef(new WeakMap<DataRow, GridItem>());
  return useMemo(
    () =>
      rows.map((row, index) => {
        const cached = cache.current.get(row);
        if (cached && cached.index === index && cached.rowKey === rowKey) return cached;
        const value = rowKey ? row[rowKey] : undefined;
        const rowId = value === undefined || value === null ? undefined : String(value);
        const item = { id: rowId ?? `#${index}`, rowId, index, row, rowKey };
        cache.current.set(row, item);
        return item;
      }),
    [rows, rowKey],
  );
}

/** `value` in a ref updated after each render, for callbacks that must keep one identity. */
function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  return latest;
}

/** The cell editing state, and opening the editor on the cell element `cell` with optional typed text. */
function useCellEditing(props: DataGridProps) {
  const latest = useLatest(props);
  const [editing, setEditing] = useState<GridEditing['editing']>(null);
  const commit = useCallback(
    (row: number, column: GridColumn, text: string) => {
      setEditing(null);
      const current = latest.current.rows[row];
      if (!current || text === shownText(current, column)) return;
      latest.current.onApply({
        name: 'data.setCells',
        input: { start: { row, column: column.key }, cells: [[text]] },
      });
    },
    [latest],
  );
  const cancel = useCallback(() => setEditing(null), []);
  const open = useCallback(
    (cell: HTMLElement, typed?: string): boolean => {
      const row = Number(cell.dataset.row);
      const column = latest.current.columns.find(({ key }) => key === cell.dataset.column);
      const value = latest.current.rows[row];
      if (!column || !value || !isEditable(value, column)) return false;
      setEditing({ row, column: column.key, text: typed ?? shownText(value, column) });
      return true;
    },
    [latest],
  );
  const context = useMemo(() => ({ editing, commit, cancel }), [editing, commit, cancel]);
  return { context, open };
}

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
 */
function focusWhenRendered(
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
 */
function useRevealedCell(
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

type Range = ReturnType<typeof useRange>;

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
  { current, select }: Range,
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

/** Rows one Page Up or Page Down moves: the body rows the grid's viewport shows. */
function pageRows(grid: HTMLElement): number {
  return Math.max(1, Math.floor((grid.clientHeight - HEADING_HEIGHT) / ROW_HEIGHT));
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
  { current, select }: Range,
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
 * Copy and paste on a cell: a copy puts the selected range's TSV on the clipboard, and a paste
 * writes the pasted block from the range's top left (or the cell, when it is outside the range)
 * and stops the Data step's own paste listener from opening the import dialog. Text fields keep
 * their own copy and paste.
 */
function useClipboard(latest: RefObject<DataGridProps>, { current }: Range) {
  const onCopy = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const { rows, columns } = latest.current;
      const range = current.current;
      if (isTextEntry(event.target) || !range || !cellAddress(event.target as Element, columns))
        return;
      event.clipboardData.setData('text/plain', rangeText(rows, columns, range));
      event.preventDefault();
    },
    [latest, current],
  );
  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLElement>) => {
      const { rows, columns, onApply } = latest.current;
      const at = cellAddress(event.target as Element, columns);
      const text = event.clipboardData.getData('text/plain');
      if (isTextEntry(event.target) || !at || !text) return;
      event.preventDefault();
      event.stopPropagation();
      const range = current.current;
      const corner =
        range && contains(range, at) ? bounds(range) : { top: at.row, left: at.column };
      onApply(pasteCall(text, { row: corner.top, column: corner.left }, rows, columns));
    },
    [latest, current],
  );
  return { onCopy, onPaste };
}

/** A ref that names its cell, since React Aria's `Cell` takes no `aria-label`. */
function labelled(name: string) {
  return (element: HTMLElement | null) => {
    element?.setAttribute('aria-label', name);
  };
}

/** The classes of a column's cells: numbers in mono on the right, a hidden column dimmed. */
function cellClass({ type, hidden }: GridColumn): string {
  const text = type === 'number' ? 'type-data justify-end' : 'type-body';
  return `${CELL_CLASS} ${text} ${hidden ? 'text-muted' : 'text-ink'}`;
}

/**
 * The source rows with a header per column and a row number per row, virtualized; an empty
 * source shows a line saying so.
 * @throws Never.
 */
export function DataGrid(props: DataGridProps): JSX.Element {
  const { rows, rowKey, columns, onApply } = props;
  const grid = useRef<HTMLTableElement>(null);
  const latest = useLatest(props);
  const latestColumns = useLatest(columns);
  useRevealedCell(grid, props);
  const items = useGridItems(rows, rowKey);
  const latestItems = useLatest(items);
  const selection = useRange();
  const { context, open } = useCellEditing(props);
  const apply = useCallback((call: OperationCall) => latest.current.onApply(call), [latest]);
  const rowIds = useCallback(
    (top: number, bottom: number) =>
      latestItems.current.slice(top, bottom + 1).flatMap(({ rowId }) => rowId ?? []),
    [latestItems],
  );
  const onKeyDownCapture = useGridKeys(grid, latest, selection, open);
  const pointer = usePointerSelection(latestColumns, selection);
  const clipboard = useClipboard(latest, selection);

  const renderRow = useCallback(
    (item: GridItem) => (
      <Row id={item.id}>
        <Cell className="flex h-full items-center border-r border-b border-line bg-panel">
          <RowHeader rowId={item.rowId} index={item.index} rowIds={rowIds} onApply={apply} />
        </Cell>
        {columns.map((column, columnIndex) => (
          <Cell
            key={column.key}
            ref={labelled(cellName(column, item.index))}
            data-row={item.index}
            data-column={column.key}
            textValue={shownText(item.row, column)}
            className={cellClass(column)}
            onDoubleClick={(event) => open(event.currentTarget)}
          >
            <CellContent
              row={item.row}
              index={item.index}
              column={column}
              columnIndex={columnIndex}
            />
          </Cell>
        ))}
      </Row>
    ),
    [columns, apply, open, rowIds],
  );

  return (
    <section
      aria-label="Data editor"
      className="grid min-w-0 gap-2 p-4"
      onKeyDownCapture={onKeyDownCapture}
      {...pointer}
      {...clipboard}
    >
      <p className="type-caption text-muted">
        Double click a cell or press Enter to edit it. Blank cells remain missing observations.
      </p>
      {rows.length > 0 ? (
        <GridEditContext value={context}>
          <GridSelectionContext value={selection.range}>
            <Virtualizer layout={WindowedTableLayout} layoutOptions={LAYOUT}>
              <Table
                ref={grid}
                aria-label="Data editor"
                className="h-120 w-full overflow-auto border-t border-l border-line bg-canvas"
              >
                <TableHeader>
                  <Column
                    id={ROW_NUMBER_COLUMN}
                    isRowHeader
                    width={ROW_NUMBER_WIDTH}
                    className={HEADER_CLASS}
                  >
                    <span className="sr-only">Row</span>
                  </Column>
                  {columns.map((column) => (
                    <Column
                      key={column.key}
                      id={column.key}
                      width={COLUMN_WIDTH}
                      textValue={column.label}
                      className={HEADER_CLASS}
                    >
                      <ColumnHeader
                        column={column.key}
                        type={column.type}
                        format={column.format}
                        rows={rows}
                        onApply={onApply}
                      />
                    </Column>
                  ))}
                </TableHeader>
                <TableBody items={items} dependencies={[columns, renderRow]}>
                  {renderRow}
                </TableBody>
              </Table>
            </Virtualizer>
          </GridSelectionContext>
        </GridEditContext>
      ) : (
        <p>No observations. Import data to start a visualization.</p>
      )}
    </section>
  );
}
