/**
 * The geography picker's place column fields: "Places are in" for a one-part set, and County then
 * State for a two-part set, laid out as Refine's Geography section lays out its own. State offers
 * None, so a FIPS column alone stays a county match, leaves out the county column itself, and
 * waits until a county column is chosen.
 */
import type { JSX } from 'react';
import { Field, Select } from '../../../ui';
import { fromOption, toOption, withNone } from '../../field-options';

/** Props for {@link PlaceFields}. */
export interface PlaceFieldsProps {
  /** 1 for one place column, 2 for a county column and its state column. */
  keyParts: 1 | 2;
  /** Every column of the table, in table order. */
  columns: readonly string[];
  /** The columns chosen now, best first; empty when none is. */
  value: readonly string[];
  onChange: (columns: string[]) => void;
}

/** The place column selects for the set the picker has selected. */
export function PlaceFields({ keyParts, columns, value, onChange }: PlaceFieldsProps): JSX.Element {
  const options = columns.map((column) => ({ value: column, label: column }));
  const [first = null, second] = value;
  if (keyParts === 1)
    return (
      <Field label="Places are in">
        <Select
          label="Places are in"
          placeholder="Choose a column"
          options={options}
          value={first}
          onChange={(column) => onChange([column])}
        />
      </Field>
    );
  return (
    <div className="grid gap-2">
      <Field label="County">
        <Select
          label="County"
          placeholder="Choose a column"
          options={options}
          value={first}
          onChange={(county) =>
            onChange(second === undefined || second === county ? [county] : [county, second])
          }
        />
      </Field>
      <Field label="State">
        <Select
          label="State"
          options={withNone(
            options.filter((option) => option.value !== first),
            'None',
          )}
          value={toOption(second)}
          isDisabled={first === null}
          onChange={(option) => {
            const state = fromOption(option);
            if (first !== null) onChange(state === undefined ? [first] : [first, state]);
          }}
        />
      </Field>
    </div>
  );
}
