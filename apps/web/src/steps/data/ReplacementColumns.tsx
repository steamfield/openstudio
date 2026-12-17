/**
 * The "Match replacement columns" section of the import dialog: one Select per existing field,
 * so a replace names which column of the new data feeds it. Used for pasted text and for a
 * chosen workbook sheet alike. A field fed by a column of another name is listed as
 * "Use Area for Region" before the replace commits.
 */

import type { JSX } from 'react';
import { Select } from '../../ui';

/** Props for {@link ReplacementColumns}. */
export interface ReplacementColumnsProps {
  /** The fields a replacement column can feed: current fields, then missing recipe inputs. */
  fields: string[];
  /** The columns the new data offers. */
  columns: string[];
  /** The author's choices so far, existing field to replacement column. */
  mapping: Record<string, string>;
  /** Called with the mapping after one field's choice changes. */
  onMappingChange: (mapping: Record<string, string>) => void;
}

/** One Select per existing field, defaulting to the imported column with the same name. */
export function ReplacementColumns({
  fields,
  columns,
  mapping,
  onMappingChange,
}: ReplacementColumnsProps): JSX.Element {
  const options = columns.map((column) => ({ value: column, label: column }));
  const chosen = (field: string) => mapping[field] ?? (columns.includes(field) ? field : null);
  const renamed = fields.flatMap((field) => {
    const column = chosen(field);
    return column !== null && column !== field ? [[field, column] as const] : [];
  });
  return (
    <fieldset className="grid gap-2">
      <legend className="type-label-strong text-ink">Match replacement columns</legend>
      <p className="type-body ">
        Existing field names and preparation are retained. New observations receive new row
        identities.
      </p>
      {fields.map((field) => (
        <Select
          key={field}
          label={field}
          options={options}
          value={chosen(field)}
          placeholder="Choose replacement column"
          onChange={(column) => onMappingChange({ ...mapping, [field]: column })}
        />
      ))}
      {renamed.length > 0 && (
        <ul className="type-body grid gap-1">
          {renamed.map(([field, column]) => (
            <li key={field}>{`Use ${column} for ${field}`}</li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
