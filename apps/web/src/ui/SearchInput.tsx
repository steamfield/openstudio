/**
 * SearchInput: a search box that narrows a list as the author types, such as the geography
 * picker's sets or the places that did not match. React Aria's SearchField, so Escape clears it,
 * with the text input's look: a `line-control` edge, `line-strong` on hover, and no browser
 * clear button beside the text.
 */
import type { JSX } from 'react';
import { Input, SearchField } from 'react-aria-components';

/** Props for {@link SearchInput}. */
export interface SearchInputProps {
  /** The field's accessible name, such as "Search geographies". */
  label: string;
  /** Muted text while empty, such as "Find a place". */
  placeholder: string;
  /** The text typed. */
  value: string;
  /** Called with the text on each keystroke. */
  onChange(value: string): void;
}

const SEARCH_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas px-2 text-ink ' +
  'placeholder:text-muted transition-chrome data-hovered:border-line-strong ' +
  'data-focus-visible:focus-ring [&::-webkit-search-cancel-button]:hidden';

/** A search box over a list. */
export function SearchInput({
  label,
  placeholder,
  value,
  onChange,
}: SearchInputProps): JSX.Element {
  return (
    <SearchField aria-label={label} value={value} onChange={onChange}>
      <Input placeholder={placeholder} className={SEARCH_CLASSES} />
    </SearchField>
  );
}
