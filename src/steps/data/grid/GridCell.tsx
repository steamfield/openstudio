/**
 * One Data grid cell's contents: the value as written in its column's format, or, while the cell
 * is being edited, a text field with the cell's name. Which cell is being edited comes from
 * {@link GridEditContext}, so React Aria's cached cells never rebuild when editing starts or
 * ends. Lane 3/a adds the active and selected states.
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
import { cellText } from '../../../core/reading/cells';
import { TextField } from '../../../ui';
import type { GridColumn } from './types';

/** The cell being edited and how its editor ends. */
export interface GridEditing {
  /** The cell being edited, by view row and column key, with the text its editor starts with. */
  editing: { row: number; column: string; text: string } | null;
  /** Ends the edit and writes `text` to the cell, unless it is the text the cell already shows. */
  commit(row: number, column: GridColumn, text: string): void;
  /** Ends the edit and keeps the cell as it was. */
  cancel(): void;
}

/** The grid's editing state, provided by `DataGrid`. */
export const GridEditContext = createContext<GridEditing>({
  editing: null,
  commit: () => {},
  cancel: () => {},
});

/** Finds the editor's wrapper, so the grid can keep arrow keys inside the text field. */
export const CELL_EDITOR_SELECTOR = '[data-cell-editor]';

/** The cell's accessible name, which its editor shares: "Rate, row 6". */
export function cellName(column: GridColumn, row: number): string {
  return `${column.label}, row ${row + 1}`;
}

/** The text a cell shows and starts its editor with; a list value shows as JSON and is not editable. */
export function shownText(row: DataRow, column: GridColumn): string {
  const value = row[column.key];
  return Array.isArray(value) ? JSON.stringify(value) : cellText(value, column.format);
}

/** Whether the value in `row` can be edited as text in the grid. */
export function isEditable(row: DataRow, column: GridColumn): boolean {
  return !Array.isArray(row[column.key]);
}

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

/** Props for {@link CellContent}. */
export interface CellContentProps {
  /** The source row, whose object changes only when the row does. */
  row: DataRow;
  /** The row's view index. */
  index: number;
  column: GridColumn;
}

/**
 * The value a cell shows, or its editor while it is the cell being edited. Memoized on its row
 * object, index and column, so scrolling and edits elsewhere do not render it again.
 * @throws Never.
 */
export const CellContent = memo(function CellContent({
  row,
  index,
  column,
}: CellContentProps): JSX.Element {
  const { editing, commit, cancel } = useContext(GridEditContext);
  if (editing && editing.row === index && editing.column === column.key) {
    return (
      <CellEditor
        label={cellName(column, index)}
        initial={editing.text}
        isMono={column.type === 'number'}
        onCommit={(text) => commit(index, column, text)}
        onCancel={cancel}
      />
    );
  }
  return <span className="truncate">{shownText(row, column)}</span>;
});
