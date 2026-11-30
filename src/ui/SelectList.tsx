/** A single-selection list contract for inspector rows. */
import type { ReactNode } from 'react';

/** Row identity, accessible text and controlled selection. @throws Never. */
export interface SelectListProps<T> {
  label: string;
  items: readonly T[];
  getKey: (item: T) => string;
  getTextValue: (item: T) => string;
  selectedKey: string | null;
  onSelect: (item: T) => void;
  children: (item: T) => ReactNode;
}

/** Renders the inspector's selectable rows. @throws Never. */
export function SelectList<T>(_props: SelectListProps<T>): ReactNode {
  return null;
}
