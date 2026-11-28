/**
 * RadioGroup: React Aria's RadioGroup, a stacked list of round radios filled
 * with `ink` when chosen. Each option's label row is its press target,
 * `h-control` tall. Arrow keys move the choice.
 */

/** One radio. */
export interface RadioOption<T extends string> {
  /** The value reported by `onChange`. */
  value: T;
  /** The radio's visible label and accessible name. */
  label: string;
  /** Shows the radio but stops it being chosen. */
  isDisabled?: boolean;
}

/** Props for {@link RadioGroup}. */
export interface RadioGroupProps<T extends string> {
  /** The group's accessible name, such as "Import action". */
  label: string;
  /** The radios, in order. */
  options: readonly RadioOption<T>[];
  /** The chosen value. */
  value: T;
  /** Called with the newly chosen value. */
  onChange: (value: T) => void;
  /** Disables every radio. */
  isDisabled?: boolean;
}

/** A group of radios. */
export function RadioGroup<T extends string>(_props: RadioGroupProps<T>) {
  return <span data-stub="RadioGroup" />;
}
