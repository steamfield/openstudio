/**
 * One Data grid cell's contents and states: the value as written in its column's format, or,
 * while the cell is being edited, a text field with the cell's name; and whether the cell is in
 * the selected range or is the active cell. Editing and selection come from
 * {@link GridEditContext} and {@link GridSelectionContext}, so React Aria's cached cells never
 * rebuild when either changes; each cell marks its own `gridcell` element.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import {
  createContext,
  type JSX,
  memo,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { TextField } from '../../../ui';
import { cellName, shownText } from '../grid';
import { contains } from './selection';
import type { CellRange, GridColumn } from './types';

/** The cell being edited and how its editor ends. */
export interface GridEditing {
  /** The cell being edited, by view row and column key, with the text its editor starts with. */
  editing: { row: number; column: string; text: string } | null;
  /** Ends the edit and writes `text` to the cell, unless it is the text the cell already shows. */
  commit(row: number, column: GridColumn, text: string): void;
  /** Ends the edit and keeps the cell as it was. */
  cancel(): void;
}

/** The selected range, provided by `DataGrid`; null before anything is selected. */
export const GridSelectionContext = createContext<CellRange | null>(null);

/** The grid's editing state, provided by `DataGrid`. */
export const GridEditContext = createContext<GridEditing>({
  editing: null,
  commit: () => {},
  cancel: () => {},
});

/** Finds the editor's wrapper, so the grid can keep arrow keys inside the text field. */
export const CELL_EDITOR_SELECTOR = '[data-cell-editor]';

interface CellEditorProps {
  label: string;
  initial: string;
  isMono: boolean;
  onCommit(text: string): void;
  onCancel(): void;
}

/**
 * The text field over a cell, focused with the caret at the end. Enter commits and Escape
 * cancels, both returning focus to the cell; leaving the field commits. Its keys are stopped at
 * the field with a native listener, which runs before React Aria's bubbling handlers, so the grid
 * neither presses, moves nor type-selects while the author types.
 */
function CellEditor({ label, initial, isMono, onCommit, onCancel }: CellEditorProps): JSX.Element {
  const [draft, setDraft] = useState(initial);
  const wrapper = useRef<HTMLDivElement>(null);
  const latest = useRef({ draft, onCommit, onCancel, settled: false });
  useLayoutEffect(() => {
    Object.assign(latest.current, { draft, onCommit, onCancel });
  });

  useLayoutEffect(() => {
    const input = wrapper.current?.querySelector('input');
    if (!input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key !== 'Enter' && event.key !== 'Escape') return;
      event.preventDefault();
      latest.current.settled = true;
      input.closest<HTMLElement>('[role="gridcell"]')?.focus();
      if (event.key === 'Enter') latest.current.onCommit(latest.current.draft);
      else latest.current.onCancel();
    };
    input.addEventListener('keydown', onKeyDown);
    return () => input.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div ref={wrapper} data-cell-editor="" className="w-full [&_input]:rounded-none">
      <TextField
        label={label}
        value={draft}
        onChange={setDraft}
        onBlur={() => {
          if (!latest.current.settled) onCommit(draft);
        }}
        isMono={isMono}
      />
    </div>
  );
}

/**
 * Marks the `gridcell` holding `element`: `aria-selected` and `data-in-range` while it is in the
 * selected range, `data-active` while it is the range's focus. React Aria's `Cell` takes these
 * from the cached collection, so the cell's own contents set them.
 */
function markCell(element: Element | null, selected: boolean, active: boolean): void {
  const cell = element?.closest('[role="gridcell"]');
  if (!cell) return;
  cell.setAttribute('aria-selected', String(selected));
  cell.toggleAttribute('data-in-range', selected);
  cell.toggleAttribute('data-active', active);
}

/** Props for {@link CellContent}. */
export interface CellContentProps {
  /** The source row, whose object changes only when the row does. */
  row: DataRow;
  /** The row's view index. */
  index: number;
  column: GridColumn;
  /** The column's view index, for the selected range. */
  columnIndex: number;
}

/**
 * The value a cell shows, or its editor while it is the cell being edited, with the cell marked
 * selected or active. Memoized on its row object, index and column, so scrolling and edits
 * elsewhere do not render it again.
 * @throws Never.
 */
export const CellContent = memo(function CellContent({
  row,
  index,
  column,
  columnIndex,
}: CellContentProps): JSX.Element {
  const { editing, commit, cancel } = useContext(GridEditContext);
  const range = useContext(GridSelectionContext);
  const marker = useRef<HTMLDivElement>(null);
  const selected = range !== null && contains(range, { row: index, column: columnIndex });
  const active = range?.focus.row === index && range.focus.column === columnIndex;
  useLayoutEffect(() => markCell(marker.current, selected, active));
  const isEditing = editing?.row === index && editing.column === column.key;
  return (
    <div ref={marker} className="contents">
      {isEditing ? (
        <CellEditor
          label={cellName(column, index)}
          initial={editing.text}
          isMono={column.type === 'number'}
          onCommit={(text) => commit(index, column, text)}
          onCancel={cancel}
        />
      ) : (
        <span className="truncate">{shownText(row, column)}</span>
      )}
    </div>
  );
});
