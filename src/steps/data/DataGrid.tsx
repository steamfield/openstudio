/** Edits source cells, read and shown in each column's format, and column types through the Data operations. */

import { type JSX, type RefObject, useEffect, useRef, useState } from 'react';
import { fieldType } from '../../core/document';
import { CellReadError } from '../../core/errors';
import type { OperationCall } from '../../core/operations/types';
import type { StudioProject } from '../../core/project';
import { cellText } from '../../core/reading/cells';
import { useEditor } from '../../editor/EditorProvider';
import { Button } from '../../ui';
import { DraftTextField } from '../DraftTextField';
import { ColumnHeader } from './ColumnHeader';
import { type EditedColumn, editedCell, gridColumns, pageLabel, pageStart } from './grid';

const PAGE_SIZE = 20;

/** The source field holding each row's identity value, if the source has one. */
function identityField({ sourceKey, sourceFields }: StudioProject): string | undefined {
  return (
    sourceKey ??
    Object.keys(sourceFields ?? {}).find((field) => sourceFields?.[field]?.role === 'identity')
  );
}

/**
 * Honors the editor's `revealedCell`: turns to the page that holds the row, focuses the cell's
 * text field once that page is shown, then reports the request handled. A row that is no longer
 * in the source is handled without moving.
 */
function useRevealedCell(
  grid: RefObject<HTMLElement | null>,
  page: number,
  setPage: (page: number) => void,
) {
  const { state, dispatch } = useEditor();
  const project = state.history.present;
  const revealed = state.revealedCell;
  useEffect(() => {
    if (!revealed) return;
    const key = identityField(project);
    const index = key ? project.source.findIndex((row) => String(row[key]) === revealed.row) : -1;
    const target = Math.floor(index / PAGE_SIZE);
    if (index >= 0 && pageStart(page, project.source.length, PAGE_SIZE) !== target * PAGE_SIZE) {
      setPage(target);
      return;
    }
    if (index >= 0) cellField(grid.current, revealed.row, revealed.column)?.focus();
    dispatch({ type: 'dataCellRevealHandled' });
  }, [revealed, project, page, setPage, grid, dispatch]);
}

/** The text field of the cell in `row` (an identity value) and `column`, when it is on the page shown. */
function cellField(grid: HTMLElement | null, row: string, column: string): HTMLInputElement | null {
  const cell = [...(grid?.querySelectorAll<HTMLElement>('td[data-column]') ?? [])].find(
    (candidate) => candidate.dataset.row === row && candidate.dataset.column === column,
  );
  return cell?.querySelector('input') ?? null;
}

/** The editable source rows, with one header per column and 20 rows per page. */
export function DataGrid(): JSX.Element {
  const { state, apply } = useEditor();
  const project = state.history.present;
  const { source, sourceFields } = project;
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const section = useRef<HTMLElement>(null);
  useRevealedCell(section, page, setPage);
  const key = identityField(project);
  const columns: EditedColumn[] = gridColumns(source, sourceFields).map((name) => ({
    name,
    type: fieldType(source, name, sourceFields),
    format: project.columns?.[name]?.format,
  }));
  const start = pageStart(page, source.length, PAGE_SIZE);

  function applyFromHeader(call: OperationCall): boolean {
    setError('');
    return apply(call);
  }

  function editCell(index: number, column: EditedColumn, text: string) {
    const row = source[index];
    let edit: ReturnType<typeof editedCell>;
    try {
      edit = editedCell(row[column.name], text, column);
    } catch (reason) {
      if (!(reason instanceof CellReadError)) {
        console.error('Could not read the edited cell.', reason);
        setError('This cell could not be read. Reload the page and try again.');
        return;
      }
      setError(reason.message);
      return;
    }
    setError('');
    if (!edit.changed) return;
    const nextSource = [...source];
    nextSource[index] = { ...row, [column.name]: edit.value };
    apply({ name: 'data.editSource', input: { source: nextSource, sourceFields } });
  }

  return (
    <section ref={section} aria-label="Data editor" className="grid min-w-0 gap-2 p-4">
      <p className="type-caption text-muted">
        Edit a value or correct a field type. Blank cells remain missing observations.
      </p>
      {error && (
        <p role="alert" className="type-caption wrap-anywhere text-danger">
          {error}
        </p>
      )}
      {source.length > 0 ? (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 border-t border-l border-line">
            <thead className="bg-panel text-left">
              <tr>
                <th scope="col" className="w-10 border-r border-b border-line border-b-line-strong">
                  <span className="sr-only">Row</span>
                </th>
                {columns.map(({ name, type }) => (
                  <th
                    key={name}
                    scope="col"
                    className="min-w-36 border-r border-b border-line border-b-line-strong p-2"
                  >
                    <ColumnHeader
                      column={name}
                      type={type}
                      format={project.columns?.[name]?.format}
                      rows={source}
                      onApply={applyFromHeader}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {source.slice(start, start + PAGE_SIZE).map((row, offset) => {
                const index = start + offset;
                return (
                  <tr key={`${String(row._rowId ?? 'row')}:${index}`}>
                    <th
                      scope="row"
                      className="type-data border-r border-b border-line bg-panel px-2 text-muted"
                    >
                      {index + 1}
                    </th>
                    {columns.map((column) => (
                      <td
                        key={column.name}
                        data-row={key === undefined ? undefined : String(row[key])}
                        data-column={column.name}
                        className="border-r border-b border-line"
                      >
                        {Array.isArray(row[column.name]) ? (
                          <span className="block px-2">{JSON.stringify(row[column.name])}</span>
                        ) : (
                          <form
                            className="[&_input]:rounded-none [&_input:not([data-hovered],[data-focus-visible])]:border-transparent"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const input = event.currentTarget.elements.item(0);
                              if (input instanceof HTMLInputElement)
                                editCell(index, column, input.value);
                            }}
                          >
                            <DraftTextField
                              label={`${column.name}, row ${index + 1}`}
                              value={cellText(row[column.name], column.format)}
                              isMono={column.type === 'number'}
                              onCommit={(text) => editCell(index, column, text)}
                            />
                          </form>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No observations. Import data to start a visualization.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button isDisabled={start === 0} onPress={() => setPage(Math.floor(start / PAGE_SIZE) - 1)}>
          Previous
        </Button>
        <output className="type-caption text-muted">
          {pageLabel(start, source.length, PAGE_SIZE)}
        </output>
        <Button
          isDisabled={start + PAGE_SIZE >= source.length}
          onPress={() => setPage(Math.floor(start / PAGE_SIZE) + 1)}
        >
          Next
        </Button>
      </div>
    </section>
  );
}
