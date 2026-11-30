/**
 * The "Match replacement columns" section of the import dialog: one Select per existing field,
 * so a replace names which column of the new data feeds it. Used for pasted text and for a
 * chosen workbook sheet alike.
 */

import type { JSX } from 'react';
import { Select } from '../../ui';

/** Props for {@link ReplacementColumns}. */
export interface ReplacementColumnsProps {
  /** The existing fields that need a replacement column. */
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
          value={mapping[field] ?? (columns.includes(field) ? field : null)}
          placeholder="Choose replacement column"
          onChange={(column) => onMappingChange({ ...mapping, [field]: column })}
        />
      ))}
    </fieldset>
  );
}
