import type { IconName } from './Icon';

/**
 * Select: React Aria's Select, a trigger with a `line-control` edge and a caret
 * that opens a listbox in a popover. The chosen option takes a `panel` fill, a
 * 2px `accent` leading rule and a check. Inside a {@link Field} it takes the
 * Field's help and error.
 */

/** One choice in a {@link Select} or {@link Combobox}. */
export interface SelectOption<T extends string> {
  /** The value reported by `onChange`. */
  value: T;
  /** The option's text, shown in the list and in the trigger once chosen. */
  label: string;
  /** A leading icon, used only for a column's type: `text-t`, `hash` or `calendar-blank`. */
  icon?: IconName;
  /** A short muted note at the option's right, such as a column's range "3.6 to 8.1". */
  meta?: string;
  /** Shows the option but stops it being chosen, such as a retained custom order. */
  isDisabled?: boolean;
}

/** Props for {@link Select}. */
export interface SelectProps<T extends string> {
  /** The trigger's accessible name, such as "Measure" or "Export format". */
  label: string;
  /** The choices, in order. */
  options: readonly SelectOption<T>[];
  /** The chosen value, or null to show the placeholder. */
  value: T | null;
  /** Called with the chosen value. */
  onChange: (value: T) => void;
  /** Muted trigger text while nothing is chosen, such as "Choose a field". */
  placeholder?: string;
  /** Disables the trigger. */
  isDisabled?: boolean;
}

/** A single-choice select. */
export function Select<T extends string>(_props: SelectProps<T>) {
  return <span data-stub="Select" />;
}
