/**
 * The Data grid: the source rows in a React Aria `Table` inside a `Virtualizer` with a windowed
 * layout, so only the rows near the viewport are in the page. Each cell is a `gridcell` named
 * "<column>, row <n>" showing its value in the column's format. Selection and its keys are
 * `grid/useGridSelection.ts`, copy and paste `grid/useGridClipboard.ts`, and moving focus to a
 * cell `grid/focusCell.ts`. Enter, F2, double click or typing edits a cell. Every change is one
 * `onApply` call.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { CellReadError } from '@openstudio/core/errors';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { columnRequiresTypedValues } from '@openstudio/core/reading/column-usage';
import { type JSX, useCallback, useMemo, useRef, useState } from 'react';
import {
  Cell,
  Column,
  Row,
  Table,
  TableBody,
  TableHeader,
  Virtualizer,
} from 'react-aria-components';
import { reportOperationFailure } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import {
  classes,
  TABLE_CELL_CLASS,
  TABLE_FRAME_CLASS,
  TABLE_HEADER_CLASS,
  WindowedTableLayout,
} from '../../ui';
import { ColumnHeader, hasSubline } from './ColumnHeader';
import { cellName, isEditable, shownText } from './grid';
import {
  COLUMN_WIDTH,
  HEADING_HEIGHT,
  ROW_HEIGHT,
  ROW_NUMBER_WIDTH,
  TALL_HEADING_HEIGHT,
  useRevealedCell,
} from './grid/focusCell';
import {
  CellContent,
  GridEditContext,
  type GridEditing,
  GridSelectionContext,
} from './grid/GridCell';
import { RowHeader } from './grid/RowMenu';
import type { DataGridProps, GridColumn } from './grid/types';
import { useGridClipboard } from './grid/useGridClipboard';
import { useGridSelection, useLatest } from './grid/useGridSelection';

const LAYOUT = { rowHeight: ROW_HEIGHT, headingHeight: HEADING_HEIGHT, gap: 0 };
const TALL_LAYOUT = { ...LAYOUT, headingHeight: TALL_HEADING_HEIGHT };
/** A number, so the row number column's id never equals a source column name. */
const ROW_NUMBER_COLUMN = -1;

/** Top-aligned, so the menu buttons line up whether or not a column has a line under its button. */
const HEADER_CLASS = classes(TABLE_HEADER_CLASS, 'pt-1.5');
const CELL_CLASS = classes(
  TABLE_CELL_CLASS,
  'outline-none data-in-range:bg-accent-wash data-active:focus-ring-inset data-focused:focus-ring-inset',
);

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
/** The cell editing state, and opening the editor on the cell element `cell` with optional typed text. */
function useCellEditing(props: DataGridProps) {
  const latest = useLatest(props);
  const { commandDeps } = useEditor();
  const [editing, setEditing] = useState<GridEditing['editing']>(null);
  const activeEdit = useLatest(editing);
  const commit = useCallback(
    (row: number, column: GridColumn, text: string) => {
      const current = latest.current.rows[row];
      if (!current || text === shownText(current, column)) {
        setEditing(null);
        return true;
      }
      const call: TypedOperationCall = {
        name: 'data.setCells',
        input: { start: { row, column: column.key }, cells: [[text]] },
      };
      const result = latest.current.onApplyResult(call);
      if (!result.ok && !(result.cause instanceof CellReadError)) {
        reportOperationFailure(commandDeps, call, result);
        setEditing(null);
        return true;
      }
      if (result.ok) setEditing(null);
      else {
        const required = columnRequiresTypedValues(
          commandDeps.getState().history.present,
          column.key,
        );
        const noun = column.type === 'number' ? 'numbers' : 'dates';
        setEditing({
          row,
          column: column.key,
          text,
          error: required
            ? `“${text}” isn't a ${column.type}. ${column.label} is plotted as ${noun}, so enter a ${column.type}.`
            : result.message,
          canReadAsText: !required,
        });
      }
      return result.ok;
    },
    [latest, commandDeps],
  );
  const readAsText = useCallback(
    (row: number, column: GridColumn, text: string) => {
      const result = latest.current.onApplyBatch(
        [
          { name: 'data.setColumnType', input: { column: column.key, type: 'text' } },
          { name: 'data.setCells', input: { start: { row, column: column.key }, cells: [[text]] } },
        ],
        `Read ${column.label} as text and edit row ${row + 1}`,
      );
      if (result.ok) setEditing(null);
      else setEditing({ row, column: column.key, text, error: result.message });
      return result.ok;
    },
    [latest],
  );
  const abandon = useCallback(
    (row: number, column: GridColumn, text: string) => {
      commandDeps.dispatch({
        type: 'noticeShown',
        tone: 'warning',
        message: `“${text}” in ${column.label} wasn't saved.`,
        body: `Go back to Data and edit row ${row + 1} again.`,
      });
    },
    [commandDeps],
  );
  const cancel = useCallback(() => setEditing(null), []);
  const open = useCallback(
    (cell: HTMLElement, typed?: string): boolean => {
      if (activeEdit.current?.error) return false;
      const row = Number(cell.dataset.row);
      const column = latest.current.columns.find(({ key }) => key === cell.dataset.column);
      const value = latest.current.rows[row];
      if (!column || !value || !isEditable(value, column)) return false;
      setEditing({ row, column: column.key, text: typed ?? shownText(value, column) });
      return true;
    },
    [latest, activeEdit],
  );
  const context = useMemo(
    () => ({ editing, commit, cancel, readAsText, abandon }),
    [editing, commit, cancel, readAsText, abandon],
  );
  return { context, open };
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
  const { rows, rowKey, columns, onApplyResult } = props;
  const grid = useRef<HTMLTableElement>(null);
  const latest = useLatest(props);
  useRevealedCell(grid, props);
  const items = useGridItems(rows, rowKey);
  const latestItems = useLatest(items);
  const { context, open } = useCellEditing(props);
  const { range: selected, handlers } = useGridSelection(grid, props, open);
  const { notice: pasteNotice, ...clipboard } = useGridClipboard(props, selected);
  const apply = useCallback((call: TypedOperationCall) => latest.current.onApply(call), [latest]);
  const tall = useMemo(() => columns.some((column) => hasSubline(rows, column)), [rows, columns]);
  const rowIds = useCallback(
    (top: number, bottom: number) =>
      latestItems.current.slice(top, bottom + 1).flatMap(({ rowId }) => rowId ?? []),
    [latestItems],
  );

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
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-4"
      {...handlers}
      {...clipboard}
    >
      <p className="type-caption text-muted">
        Double click a cell or press Enter to edit it. Blank cells remain missing observations.
      </p>
      {pasteNotice}
      {rows.length > 0 ? (
        <GridEditContext value={context}>
          <GridSelectionContext value={selected.range}>
            <Virtualizer layout={WindowedTableLayout} layoutOptions={tall ? TALL_LAYOUT : LAYOUT}>
              <Table ref={grid} aria-label="Data editor" className={TABLE_FRAME_CLASS}>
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
                      width="1fr"
                      minWidth={COLUMN_WIDTH}
                      textValue={column.label}
                      className={HEADER_CLASS}
                    >
                      <ColumnHeader
                        column={column.key}
                        type={column.type}
                        format={column.format}
                        rows={rows}
                        hidden={column.hidden}
                        onApply={onApplyResult}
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
