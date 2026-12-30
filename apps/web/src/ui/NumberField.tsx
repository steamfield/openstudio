/**
 * NumberField: React Aria's NumberField, right-aligned mono digits with an
 * optional unit in `muted` inside the frame. The value commits on blur or Enter;
 * text that is not a number reverts to the last committed value.
 */

import { NumberField as AriaNumberField, Group, Input } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';

/** Props for {@link NumberField}. @throws Never. */
export interface NumberFieldProps {
  /** The accessible name, such as "Range minimum". The unit is not part of it. */
  label: string;
  /** The committed value, or null for an empty optional field. */
  value: number | null;
  /**
   * Called with the committed value on blur or Enter. Clearing an optional
   * field commits null; clearing a required field reverts instead.
   */
  onChange: (value: number | null) => void;
  /** The smallest value; lower input is clamped. */
  minValue?: number;
  /** The largest value; higher input is clamped. */
  maxValue?: number;
  /** The increment for the arrow keys, and the precision values snap to. */
  step?: number;
  /** A unit shown after the digits, such as "%" or "px". Never part of the value. */
  unit?: string;
  /** Edits a fraction as a percentage, including the percent sign in the input. */
  percent?: boolean;
  /** Whether the field must hold a number. When true, clearing it reverts. */
  isRequired?: boolean;
  /** Disables the field. */
  isDisabled?: boolean;
  /** An automatic value shown while the optional field is empty. */
  placeholder?: string;
  /** Overrides the surrounding Field's invalid state. */
  isInvalid?: boolean;
  /** Ids of text that describes the field outside a Field, such as a caption elsewhere. */
  'aria-describedby'?: string;
}

/** A number input with an optional unit. @throws Never. */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  percent,
  isRequired,
  placeholder,
  isInvalid,
  'aria-describedby': describedBy,
  ...props
}: NumberFieldProps) {
  const field = useFieldContext();
  const description = [field?.descriptionId, field?.errorId, describedBy].filter(Boolean).join(' ');

  return (
    <AriaNumberField
      {...props}
      aria-label={label}
      aria-describedby={description || undefined}
      value={value ?? Number.NaN}
      onChange={(next) => {
        if (!Number.isNaN(next)) onChange(next);
        else if (!isRequired) onChange(null);
      }}
      formatOptions={{
        style: percent ? 'percent' : 'decimal',
        useGrouping: false,
        maximumFractionDigits: 20,
      }}
      isInvalid={isInvalid ?? field?.isInvalid}
      isRequired={isRequired}
      isWheelDisabled
      className="w-full min-w-0"
    >
      <NumberInput unit={unit} placeholder={placeholder} />
    </AriaNumberField>
  );
}

function NumberInput({ unit, placeholder }: { unit?: string; placeholder?: string }) {
  return (
    <Group
      className={classes(
        'relative flex h-control items-center rounded-xs bg-canvas text-ink data-disabled:cursor-not-allowed data-disabled:bg-panel data-disabled:text-muted',
        'data-focus-visible:focus-ring',
        'after:pointer-events-none after:absolute after:inset-0 after:rounded-xs after:border after:border-line-control',
        'after:transition-chrome',
        'data-hovered:not-data-invalid:after:border-line-strong data-disabled:after:border-line',
        'data-invalid:not-data-disabled:after:border-2 data-invalid:not-data-disabled:after:border-danger',
      )}
    >
      <Input
        placeholder={placeholder}
        className="type-data h-control min-w-0 flex-1 border-0 bg-transparent px-2 text-right outline-none disabled:cursor-not-allowed"
        // Native paste updates the draft; React Aria's paste handler would commit it immediately.
        render={(props) => <input {...props} onPaste={undefined} />}
      />
      {unit && (
        <span
          aria-hidden="true"
          title={unit}
          className="type-label max-w-1/2 shrink-0 truncate pr-2 text-muted"
        >
          {unit}
        </span>
      )}
    </Group>
  );
}
