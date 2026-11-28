/**
 * Checkbox: React Aria's Checkbox, a 16px box filled with `ink` when checked,
 * beside its label. The whole label row is the press target, `h-control` tall,
 * so the box is easy to hit on touch.
 */

/** Props for {@link Checkbox}. */
export interface CheckboxProps {
  /** The visible label and accessible name, such as "Thousands separator". */
  label: string;
  /** Whether it is checked. */
  value: boolean;
  /** Called with the new checked state. */
  onChange: (value: boolean) => void;
  /** Disables the checkbox. */
  isDisabled?: boolean;
}

/** A checkbox with its label. */
export function Checkbox(_props: CheckboxProps) {
  return <span data-stub="Checkbox" />;
}
