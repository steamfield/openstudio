/**
 * The Data grid: the source rows in a React Aria `Table` inside a `Virtualizer`, so only the rows
 * near the viewport are in the page. Each cell is a `gridcell` named "<column>, row <n>" showing
 * its value in the column's format; Enter, F2, double click or typing opens a text field of the
 * same name, Enter commits it as one `data.setCells` call and Escape restores the cell. The grid
 * element is the scroller. Lane 3/a adds range selection, copy, paste and clearing.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import {
  type JSX,
  type KeyboardEvent,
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
  TableLayout,
  Virtualizer,
} from 'react-aria-components';
import type { OperationCall } from '../../core/operations/types';
import { useEditor } from '../../editor/EditorProvider';
import { ColumnHeader } from './ColumnHeader';
import {
  CELL_EDITOR_SELECTOR,
  CellContent,
  cellName,
  GridEditContext,
  type GridEditing,
  isEditable,
  shownText,
} from './grid/GridCell';
import { RowMenu } from './grid/RowMenu';
import type { DataGridProps, GridColumn } from './grid/types';

/** Fixed sizes, which `TableLayout` needs up front: a control's height plus the cell's padding. */
const ROW_HEIGHT = 32;
/** Room for `ColumnHeader`: the menu button, the format label and three sample values. */
const HEADING_HEIGHT = 136;
const COLUMN_WIDTH = 168;
const ROW_NUMBER_WIDTH = 56;
const LAYOUT = { rowHeight: ROW_HEIGHT, headingHeight: HEADING_HEIGHT };
/** A number, so the row number column's id never equals a source column name. */
const ROW_NUMBER_COLUMN = -1;
/** Frames to wait for a revealed row to render after scrolling to it. */
const REVEAL_FRAMES = 30;

const HEADER_CLASS = 'border-r border-b border-line border-b-line-strong bg-panel p-2 text-left';
const CELL_CLASS =
  'flex h-full items-center border-r border-b border-line px-2 outline-none data-focused:focus-ring-inset';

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
    const index = rowKey ? rows.findIndex((row) => String(row[rowKey]) === revealed.row) : -1;
    const column = columns.findIndex(({ key }) => key === revealed.column);
    let frame = 0;
    let tries = 0;
    const attempt = () => {
      const cell = grid.current?.querySelector<HTMLElement>(
        `[role="gridcell"][data-row="${index}"][data-column="${CSS.escape(revealed.column)}"]`,
      );
      if (cell || index < 0 || column < 0 || tries === REVEAL_FRAMES) {
        cell?.focus();
        dispatch({ type: 'dataCellRevealHandled' });
        return;
      }
      if (tries++ === 0 && grid.current) {
        grid.current.scrollTop = index * ROW_HEIGHT;
        grid.current.scrollLeft = column * COLUMN_WIDTH;
      }
      frame = requestAnimationFrame(attempt);
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [revealed, rows, rowKey, columns, grid, dispatch]);
}

/**
 * The grid's keys, seen before React Aria's: arrow keys in a cell's text field stay there rather
 * than moving to the next cell, and Enter, F2 or a typed character on a cell opens its editor
 * (Enter would otherwise be taken as a press on the cell).
 */
function useGridKeys(open: (cell: HTMLElement, typed?: string) => boolean) {
  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest(CELL_EDITOR_SELECTOR)) {
        if (event.key.startsWith('Arrow')) event.stopPropagation();
        return;
      }
      if (target.getAttribute('role') !== 'gridcell' || target.dataset.column === undefined) return;
      const typed = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
      if (event.key !== 'Enter' && event.key !== 'F2' && !typed) return;
      if (!open(target, typed ? event.key : undefined)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    [open],
  );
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
  useRevealedCell(grid, props);
  const items = useGridItems(rows, rowKey);
  const { context, open } = useCellEditing(props);
  const latestApply = useLatest(onApply);
  const apply = useCallback((call: OperationCall) => latestApply.current(call), [latestApply]);
  const onKeyDownCapture = useGridKeys(open);

  const renderRow = useCallback(
    (item: GridItem) => (
      <Row id={item.id}>
        <Cell className="flex h-full items-center border-r border-b border-line bg-panel">
          <RowMenu rowId={item.rowId} row={item.index + 1} onApply={apply} />
        </Cell>
        {columns.map((column) => (
          <Cell
            key={column.key}
            ref={labelled(cellName(column, item.index))}
            data-row={item.index}
            data-column={column.key}
            textValue={shownText(item.row, column)}
            className={cellClass(column)}
            onDoubleClick={(event) => open(event.currentTarget)}
          >
            <CellContent row={item.row} index={item.index} column={column} />
          </Cell>
        ))}
      </Row>
    ),
    [columns, apply, open],
  );

  return (
    <section
      aria-label="Data editor"
      className="grid min-w-0 gap-2 p-4"
      onKeyDownCapture={onKeyDownCapture}
    >
      <p className="type-caption text-muted">
        Double click a cell or press Enter to edit it. Blank cells remain missing observations.
      </p>
      {rows.length > 0 ? (
        <GridEditContext value={context}>
          <Virtualizer layout={TableLayout} layoutOptions={LAYOUT}>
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
        </GridEditContext>
      ) : (
        <p>No observations. Import data to start a visualization.</p>
      )}
    </section>
  );
}
