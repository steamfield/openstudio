import type { SelectOption } from './Select';

/**
 * Combobox: React Aria's ComboBox, a text input with a caret whose listbox
 * filters as the author types. With no match the list reads "No matches". Only a
 * listed option can be chosen. Inside a {@link Field} it takes the Field's help
 * and error.
 */

/** One choice in a {@link Combobox}; the same shape as a Select option. */
export type ComboboxOption<T extends string> = SelectOption<T>;

/** Props for {@link Combobox}. */
export interface ComboboxProps<T extends string> {
  /** The input's accessible name, such as "Find a column". */
  label: string;
  /** The choices, in order; filtered by their `label`. */
  options: readonly ComboboxOption<T>[];
  /** The chosen value, or null when nothing is chosen. */
  value: T | null;
  /** Called with the chosen value. */
  onChange: (value: T) => void;
  /** Muted input text while empty, such as "Column name". */
  placeholder?: string;
  /** Disables the input. */
  isDisabled?: boolean;
}

/** A filterable single-choice list. */
export function Combobox<T extends string>(_props: ComboboxProps<T>) {
  return <span data-stub="Combobox" />;
}
