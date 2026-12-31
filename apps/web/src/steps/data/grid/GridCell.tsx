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
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Input, TextField } from 'react-aria-components';
import { Button, classes, OverlayPopover } from '../../../ui';
import { cellName, shownText } from '../grid';
import type { CellDraft } from './cell-draft';
import { contains } from './selection';
import type { CellRange, GridColumn } from './types';

/** The cell being edited and how its editor ends. */
export interface GridEditing {
  /** The open edit, null once its row or column has changed. Its `text` lags behind {@link typed}. */
  editing: CellDraft | null;
  /** The text typed so far, which an editor starts with, so one mounted again loses nothing. */
  typed(): string;
  /** Records the text as the author types it. */
  type(text: string): void;
  /** Writes the typed text and ends the edit; false keeps a rejected draft and its reason open. */
  commit(): boolean;
  /** Retypes the column and writes the rejected text in the same undo step. */
  readAsText(): boolean;
  /** Ends the edit and keeps the cell as it was. */
  cancel(): void;
}

/** The selected range, provided by `DataGrid`; null before anything is selected. */
export const GridSelectionContext = createContext<CellRange | null>(null);

/** The grid's editing state, provided by `DataGrid`. */
export const GridEditContext = createContext<GridEditing>({
  editing: null,
  typed: () => '',
  type: () => {},
  commit: () => true,
  readAsText: () => true,
  cancel: () => {},
});

/** Finds the editor's wrapper, so the grid can keep arrow keys inside the text field. */
export const CELL_EDITOR_SELECTOR = '[data-cell-editor]';

interface CellEditorProps {
  label: string;
  /** The text the field starts with. */
  initial(): string;
  isMono: boolean;
  error?: string;
  textAction?: string;
  onType(text: string): void;
  onReadAsText(): boolean;
  onCommit(): boolean;
  onCancel(): void;
}

/**
 * The text field over a cell, focused with the caret at the end. Enter commits and Escape
 * cancels, both returning focus to the cell; leaving the field commits. Its keys are stopped at
 * the field with a native listener, which runs before React Aria's bubbling handlers, so the grid
 * neither presses, moves nor type-selects while the author types.
 */
function CellEditor({
  label,
  initial,
  isMono,
  error,
  textAction,
  onType,
  onReadAsText,
  onCommit,
  onCancel,
}: CellEditorProps): JSX.Element {
  const descriptionId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const caption = useRef<HTMLFieldSetElement>(null);
  const [draft, setDraft] = useState(initial);
  const wrapper = useRef<HTMLDivElement>(null);
  const latest = useRef({ onCommit, onCancel, settled: false });
  useLayoutEffect(() => {
    Object.assign(latest.current, { onCommit, onCancel });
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
      if (event.key === 'Escape') latest.current.onCancel();
      else if (!latest.current.onCommit()) {
        latest.current.settled = false;
        input.focus();
      }
    };
    input.addEventListener('keydown', onKeyDown);
    return () => input.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div ref={wrapper} data-cell-editor="" className="relative z-10 w-full">
      <TextField
        aria-label={label}
        aria-describedby={error ? descriptionId : undefined}
        isInvalid={Boolean(error)}
        value={draft}
        onChange={(text) => {
          setDraft(text);
          onType(text);
        }}
      >
        <Input
          ref={inputRef}
          onBlur={(event) => {
            if (
              latest.current.settled ||
              wrapper.current?.contains(event.relatedTarget) ||
              caption.current?.contains(event.relatedTarget)
            )
              return;
            latest.current.settled = true;
            if (!latest.current.onCommit()) {
              latest.current.settled = false;
              // Tab and pointer focus finish after blur; restore the rejected editor afterwards.
              queueMicrotask(() => {
                if (event.target.isConnected) event.target.focus();
              });
            }
          }}
          className={classes(
            'block h-control w-full rounded-none border border-line-control bg-canvas px-2 text-ink transition-chrome',
            'data-focus-visible:focus-ring data-invalid:border-2 data-invalid:border-danger',
            isMono ? 'type-data' : 'type-body',
          )}
        />
      </TextField>
      {error && (
        <OverlayPopover
          triggerRef={inputRef}
          isOpen
          isNonModal
          placement="bottom end"
          shouldCloseOnInteractOutside={() => false}
          className="z-20 max-w-desk p-2 text-left type-caption"
        >
          <fieldset ref={caption} aria-label={`${label} error`}>
            <p id={descriptionId} role="alert" className="text-danger">
              {error}
            </p>
            {textAction && (
              <Button
                onPress={() => {
                  latest.current.settled = true;
                  if (!onReadAsText()) latest.current.settled = false;
                }}
              >
                {textAction}
              </Button>
            )}
          </fieldset>
        </OverlayPopover>
      )}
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
  const { editing, typed, type, commit, cancel, readAsText } = useContext(GridEditContext);
  const range = useContext(GridSelectionContext);
  const marker = useRef<HTMLDivElement>(null);
  const selected = range !== null && contains(range, { row: index, column: columnIndex });
  const active = range?.focus.row === index && range.focus.column === columnIndex;
  useLayoutEffect(() => markCell(marker.current, selected, active));
  const isEditing = editing?.row === index && editing.column.key === column.key;
  return (
    <div ref={marker} className="contents">
      {isEditing ? (
        <CellEditor
          label={cellName(column, index)}
          initial={typed}
          error={editing.error}
          textAction={editing.canReadAsText ? `Read ${column.label} as text` : undefined}
          onType={type}
          onReadAsText={readAsText}
          isMono={column.type === 'number'}
          onCommit={commit}
          onCancel={cancel}
        />
      ) : (
        <span className="truncate">{shownText(row, column)}</span>
      )}
    </div>
  );
});
