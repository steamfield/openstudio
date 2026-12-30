/** A single-selection list contract for inspector rows. */
import type { PointerEvent, ReactNode } from 'react';
import { GridList, GridListItem } from 'react-aria-components';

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

/**
 * Leaves the focused field before a row acts. A row is chosen on the press, before the browser
 * moves focus, so its settings would replace the field with the typed text unsaved.
 */
function leaveField({ currentTarget }: PointerEvent<HTMLElement>) {
  const field = document.activeElement;
  if (field instanceof HTMLElement && !currentTarget.contains(field)) field.blur();
}

/** Renders the inspector's selectable rows. @throws Never. */
export function SelectList<T>({
  label,
  items,
  getKey,
  getTextValue,
  selectedKey,
  onSelect,
  children,
}: SelectListProps<T>): ReactNode {
  const rows = items.map((item) => ({ item, key: getKey(item) }));
  const choose = (key: string) => {
    const row = rows.find((row) => row.key === key);
    if (row) onSelect(row.item);
  };
  return (
    <GridList
      aria-label={label}
      onPointerDownCapture={leaveField}
      items={rows}
      selectionMode="single"
      selectionBehavior="replace"
      disallowEmptySelection
      selectedKeys={selectedKey === null ? [] : [selectedKey]}
      onAction={(key) => choose(String(key))}
      onSelectionChange={(keys) => {
        if (keys === 'all') return;
        const [key] = keys;
        if (key !== undefined) choose(String(key));
      }}
      className="grid min-w-0 border-y border-line outline-none"
    >
      {({ item, key }) => (
        <GridListItem
          id={key}
          aria-label={getTextValue(item)}
          textValue={getTextValue(item)}
          className="group option-row min-w-0 border-t border-t-line first:border-t-0 transition-chrome data-selected:bg-panel data-selected:type-body-strong data-selected:text-ink data-focus-visible:focus-ring-inset"
        >
          {children(item)}
        </GridListItem>
      )}
    </GridList>
  );
}
