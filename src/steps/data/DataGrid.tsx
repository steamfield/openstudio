/** Edits source cells and column types through the Data operations. */

import { type JSX, useState } from 'react';
import { coerceField, type FieldType, fieldType } from '../../core/document';
import { ProjectFormatError } from '../../core/errors';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Select } from '../../ui';
import { DraftTextField } from '../DraftTextField';
import { gridColumns, pageLabel, pageStart, TYPE_OPTIONS } from './grid';

const PAGE_SIZE = 20;

/** The editable source rows, with one type selector per column and 20 rows per page. */
export function DataGrid(): JSX.Element {
  const { state, apply } = useEditor();
  const { source, sourceFields } = state.history.present;
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const columns = gridColumns(source, sourceFields).map((name) => ({
    name,
    type: fieldType(source, name, sourceFields),
  }));
  const start = pageStart(page, source.length, PAGE_SIZE);

  function changeType(column: string, type: FieldType) {
    setError('');
    apply({ name: 'data.setColumnType', input: { column, type } });
  }

  function editCell(index: number, name: string, type: FieldType, text: string) {
    const row = source[index];
    if (text === String(row[name] ?? '')) return;
    let value: unknown;
    try {
      value = coerceField(text, type);
    } catch (reason) {
      if (!(reason instanceof ProjectFormatError)) {
        console.error('Could not read the edited cell.', reason);
        setError('This cell could not be read. Reload the page and try again.');
        return;
      }
      setError(reason.message);
      return;
    }
    setError('');
    if (Object.is(value, row[name])) return;
    const nextSource = [...source];
    nextSource[index] = { ...row, [name]: value };
    apply({ name: 'data.editSource', input: { source: nextSource, sourceFields } });
  }

  return (
    <section aria-label="Data editor" className="grid min-w-0 gap-2 p-4">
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
                    <div className="grid gap-1">
                      <span className="type-label-strong max-w-48 truncate" title={name}>
                        {name}
                      </span>
                      <Select
                        label={`Type of ${name}`}
                        options={TYPE_OPTIONS}
                        value={type}
                        onChange={(next) => changeType(name, next)}
                      />
                    </div>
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
                    {columns.map(({ name, type }) => (
                      <td key={name} className="border-r border-b border-line">
                        {Array.isArray(row[name]) ? (
                          <span className="block px-2">{JSON.stringify(row[name])}</span>
                        ) : (
                          <form
                            className="[&_input]:rounded-none [&_input:not([data-hovered],[data-focus-visible])]:border-transparent"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const input = event.currentTarget.elements.item(0);
                              if (input instanceof HTMLInputElement)
                                editCell(index, name, type, input.value);
                            }}
                          >
                            <DraftTextField
                              label={`${name}, row ${index + 1}`}
                              value={String(row[name] ?? '')}
                              isMono={type === 'number'}
                              onCommit={(text) => editCell(index, name, type, text)}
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
