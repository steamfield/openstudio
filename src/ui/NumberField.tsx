/**
 * NumberField: React Aria's NumberField, right-aligned mono digits with an
 * optional unit in `muted` inside the frame. The value commits on blur or Enter;
 * text that is not a number reverts to the last committed value.
 */

/** Props for {@link NumberField}. */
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
  /** Whether the field must hold a number. When true, clearing it reverts. */
  isRequired?: boolean;
  /** Disables the field. */
  isDisabled?: boolean;
}

/** A number input with an optional unit. */
export function NumberField(_props: NumberFieldProps) {
  return <span data-stub="NumberField" />;
}
