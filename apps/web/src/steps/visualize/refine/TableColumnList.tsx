/**
 * The table's Columns list in Refine: every shown column in order, then the data fields the table
 * does not show. Rows reorder by drag, show or hide by their checkbox, and open a column's settings
 * from its heading. Keeps the selected column with it through a move or a hide.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import { type TableField, tableFields } from '@openstudio/core/table/columns';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import type { TableColumnSelection } from '../../../editor/state/state';
import {
  selectedColumnIndex,
  selectionAfterHide,
  selectionAfterMove,
} from '../../../editor/state/table-column-selection';
import { Button, Checkbox, ReorderList } from '../../../ui';
import { CELL_VISUALIZATION_OPTIONS, cellVisualization } from './table-map-options';

/** Props for {@link TableColumnList}. */
export interface TableColumnListProps {
  /** The table being refined. */
  spec: TableSpec;
}

/** A row's key: shown columns by position, since two may show one field; hidden fields by name. */
function rowKey({ field, index }: TableField): string {
  return index === null ? `field:${field}` : `column:${index}`;
}

/** The "Show as" label of the column at `index`, such as "Bar". */
function showAsLabel(spec: TableSpec, index: number): string {
  const current = cellVisualization(spec.columns[index]);
  return CELL_VISUALIZATION_OPTIONS.find((option) => option.value === current)?.label ?? '';
}

/** The column target operations take for the shown column at `index`. */
function columnTarget(spec: TableSpec, index: number) {
  return { ref: formatRef({ kind: 'column', field: spec.columns[index].key }), columnIndex: index };
}

/** Props for {@link ColumnRow}. */
interface ColumnRowProps {
  spec: TableSpec;
  row: TableField;
  onShownChange: (row: TableField, shown: boolean) => void;
  onOpen: (selection: TableColumnSelection) => void;
}

/**
 * The heading takes the row's spare width and truncates, with the full text on hover; the
 * button inside it may shrink below its text so the Show as meta stays in view.
 */
const HEADING_CLASSES = 'flex min-w-0 flex-1 [&>*]:min-w-0';
const HIDDEN_HEADING_CLASSES = 'type-body min-w-0 flex-1 truncate text-muted';
const META_CLASSES = 'type-caption shrink-0 text-muted';

/** One row's content: the Show checkbox, the heading (a button for a shown column) and its Show as. */
function ColumnRow({ spec, row, onShownChange, onOpen }: ColumnRowProps): JSX.Element {
  const { field, heading, index } = row;
  return (
    <>
      <Checkbox
        label={`Show ${heading}`}
        hideLabel
        value={index !== null}
        onChange={(shown) => onShownChange(row, shown)}
      />
      {index === null ? (
        <span className={HIDDEN_HEADING_CLASSES} title={heading}>
          {heading}
        </span>
      ) : (
        <span className={HEADING_CLASSES} title={heading}>
          <Button variant="text" onPress={() => onOpen({ field, index })}>
            <span className="truncate">{heading}</span>
          </Button>
        </span>
      )}
      {index !== null && <span className={META_CLASSES}>{showAsLabel(spec, index)}</span>}
    </>
  );
}

/** The reorderable column list with show and hide, which opens the settings of the column pressed. */
export function TableColumnList({ spec }: TableColumnListProps): JSX.Element {
  const { apply, dispatch, state } = useEditor();
  const rows = tableFields(spec, state.history.present.columns);
  const index = selectedColumnIndex(spec, state.tableColumn);
  const selection = index === null || !state.tableColumn ? null : { ...state.tableColumn, index };
  const select = (next: TableColumnSelection | null) =>
    dispatch({ type: 'tableColumnSelected', selection: next });

  const move = (from: number, to: number) => {
    const input = { ...columnTarget(spec, from), to };
    if (apply({ name: 'tableColumn.move', input })) select(selectionAfterMove(selection, from, to));
  };
  const setShown = ({ field, index: at }: TableField, shown: boolean) => {
    if (shown) {
      apply({ name: 'table.showColumn', input: { field } });
      return;
    }
    if (at === null) return;
    if (apply({ name: 'tableColumn.hide', input: columnTarget(spec, at) }))
      select(selectionAfterHide(selection, at));
  };

  const open = ({ field, index: at }: TableField) => {
    if (at !== null) select({ field, index: at });
  };

  return (
    <div className="border-t border-line px-3 pt-2 pb-3">
      <ReorderList
        label="Columns"
        items={rows}
        getKey={rowKey}
        getTextValue={(row) => row.heading}
        isDraggable={(row) => row.index !== null}
        selectedKey={index === null ? null : `column:${index}`}
        onSelect={open}
        onReorder={move}
      >
        {(row) => <ColumnRow spec={spec} row={row} onShownChange={setShown} onOpen={select} />}
      </ReorderList>
    </div>
  );
}
