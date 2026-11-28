import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { coerceField, type FieldType, fieldType } from '../../core/document';
import { messageOf } from '../../editor/errors';
import { Button, Select } from '../../ui';
import { DraftTextField } from '../DraftTextField';
import { gridColumns, pageLabel, pageStart, TYPE_OPTIONS } from './grid';

const PAGE_SIZE = 20;

/** Props for {@link DataGrid}. */
export interface DataGridProps {
  /** The source rows. */
  data: DataRow[];
  /** Source field metadata, including explicit types and identity roles. */
  fields?: Record<string, FieldMetadata>;
  /** Commits edited rows and metadata through `editSource`; may throw. */
  onChange(rows: DataRow[], fields?: Record<string, FieldMetadata>): void;
}

/** The editable source rows, with one type selector per column and 20 rows per page. */
export function DataGrid({ data, fields, onChange }: DataGridProps): JSX.Element {
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const columns = gridColumns(data, fields).map((name) => ({
    name,
    type: fieldType(data, name, fields),
  }));
  const start = pageStart(page, data.length, PAGE_SIZE);

  function edit(action: () => void) {
    try {
      action();
      setError('');
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  function changeType(name: string, type: FieldType) {
    edit(() =>
      onChange(
        data.map((row) => ({ ...row, [name]: coerceField(row[name], type) })),
        { ...fields, [name]: { ...fields?.[name], type } },
      ),
    );
  }

  function editCell(index: number, name: string, type: FieldType, text: string) {
    const row = data[index];
    if (text === String(row[name] ?? '')) return;
    edit(() => {
      const value = coerceField(text, type);
      if (Object.is(value, row[name])) return;
      const next = [...data];
      next[index] = { ...row, [name]: value };
      onChange(next, fields);
    });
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
      {data.length > 0 ? (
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
              {data.slice(start, start + PAGE_SIZE).map((row, offset) => {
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
          {pageLabel(start, data.length, PAGE_SIZE)}
        </output>
        <Button
          isDisabled={start + PAGE_SIZE >= data.length}
          onPress={() => setPage(Math.floor(start / PAGE_SIZE) + 1)}
        >
          Next
        </Button>
      </div>
    </section>
  );
}
