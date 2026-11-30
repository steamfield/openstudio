/** The shared multiple-choice field contract. */

/**
 * The choices, current selection and change callback for MultiSelect.
 * @throws Never.
 */
export interface MultiSelectProps {
  label: string;
  options: readonly { id: string; name: string }[];
  selected: readonly string[];
  onChange(ids: string[]): void;
  description?: string;
}

/**
 * The multiple-choice picker stub for lane 3/b.
 * Lane 3/b must use React Aria Select with selectionMode="multiple",
 * supported by the installed react-aria-components SelectProps declarations.
 * @throws Never.
 */
export function MultiSelect(_props: MultiSelectProps) {
  return null;
}
