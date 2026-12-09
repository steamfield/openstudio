/**
 * The symbol picker's Latitude and Longitude selects, shown when the table's column names give no
 * coordinates or give two pairs: any number column, chosen before the map is built. Choosing
 * both places the symbols by them, and the list counts the rows inside each set.
 */
import type { JSX } from 'react';
import { Field, Select } from '../../../ui';

/** The two columns chosen so far; either is undefined until chosen. */
export interface PickedCoordinates {
  latitude: string | undefined;
  longitude: string | undefined;
}

/** Props for {@link PickerCoordinateFields}. */
export interface PickerCoordinateFieldsProps {
  /** The number columns offered. */
  columns: readonly string[];
  value: PickedCoordinates;
  onChange: (value: PickedCoordinates) => void;
}

const PLACEHOLDER = 'Choose a column';

/** Latitude and Longitude selects over the table's number columns. */
export function PickerCoordinateFields({
  columns,
  value,
  onChange,
}: PickerCoordinateFieldsProps): JSX.Element {
  const options = columns.map((column) => ({ value: column, label: column }));
  return (
    <div className="grid gap-2">
      <Field label="Latitude">
        <Select
          label="Latitude"
          options={options}
          value={value.latitude ?? null}
          placeholder={PLACEHOLDER}
          onChange={(latitude) => onChange({ ...value, latitude })}
        />
      </Field>
      <Field label="Longitude">
        <Select
          label="Longitude"
          options={options}
          value={value.longitude ?? null}
          placeholder={PLACEHOLDER}
          onChange={(longitude) => onChange({ ...value, longitude })}
        />
      </Field>
    </div>
  );
}
