import { type ReactNode, useContext } from 'react';
import {
  Button as AriaButton,
  ComboBox as AriaComboBox,
  ComboBoxStateContext,
  Group,
  Input,
  type Key,
  ListBox,
  ListBoxItem,
  Popover,
  Text,
} from 'react-aria-components';
import { useFieldContext } from './Field';
import { Icon } from './Icon';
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

const EMPTY_TEXT = 'No matches';

/**
 * The input carries the field look, with room on the right for the caret:
 * `line-control` edge, `line-strong` on hover, `danger` when the Field is invalid.
 */
const INPUT_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas pr-control pl-2 text-ink ' +
  'placeholder:text-muted transition-colors duration-fast ease-out ' +
  'data-hovered:border-line-strong group-data-invalid:border-danger ' +
  'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent ' +
  'data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted';

/** The caret sits inside the input's right edge and opens the full list. */
const CARET_CLASSES =
  'absolute inset-y-0 right-0 flex w-control cursor-pointer items-center justify-center text-muted ' +
  'transition-colors duration-fast ease-out data-hovered:text-ink ' +
  'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent ' +
  'data-disabled:cursor-not-allowed';

/** Overlays are `canvas` with a `line-strong` edge, no entrance animation. */
const POPOVER_CLASSES =
  'min-w-(--trigger-width) rounded-xs border border-line-strong bg-canvas shadow-overlay';
const LIST_CLASSES = 'grid py-1 outline-none';
const EMPTY_CLASSES = 'type-body px-3 py-2 text-muted';

/**
 * Options are `control` height, so 44px on coarse pointers. The focused and the
 * chosen option take the `panel` fill and the accent leading rule.
 */
const OPTION_CLASSES =
  'type-body flex min-h-control cursor-pointer items-center gap-2 border-l-2 border-transparent ' +
  'pr-3 pl-2.5 text-ink-2 outline-none ' +
  'data-focused:border-accent data-focused:bg-panel data-focused:text-ink ' +
  'data-selected:border-accent data-selected:bg-panel data-selected:text-ink ' +
  'data-disabled:cursor-not-allowed data-disabled:text-muted';

const OPTION_ICON_CLASSES = 'flex text-muted';
const OPTION_META_CLASSES = 'type-data ml-auto pl-4 text-muted';

/** One listbox row: the type icon, the label and the muted meta. */
function ComboboxOptionRow<T extends string>({ option }: { option: ComboboxOption<T> }) {
  return (
    <ListBoxItem
      id={option.value}
      textValue={option.label}
      isDisabled={option.isDisabled}
      className={OPTION_CLASSES}
    >
      {option.icon && (
        <span className={OPTION_ICON_CLASSES}>
          <Icon name={option.icon} />
        </span>
      )}
      <Text slot="label">{option.label}</Text>
      {option.meta && (
        <Text slot="description" className={OPTION_META_CLASSES}>
          {option.meta}
        </Text>
      )}
    </ListBoxItem>
  );
}

/** Joins the Field's help and error ids for `aria-describedby`, or undefined when there are none. */
function describedBy(ids: (string | undefined)[]): string | undefined {
  const present = ids.filter(Boolean);
  return present.length > 0 ? present.join(' ') : undefined;
}

/**
 * The list's popover, opened and closed only by the combobox. React Aria closes
 * a non-modal popover when the page scrolls, and the combobox then reverts the
 * typed text, so a field scrolled into view as the author starts typing would
 * lose it. Escape, a blur and a choice still close the list through the combobox.
 */
function ComboboxPopover({ children }: { children: ReactNode }) {
  // The state is null while React Aria renders the children once to collect the
  // options; the popover then falls back to its default open state.
  const state = useContext(ComboBoxStateContext);
  return (
    <Popover isOpen={state?.isOpen} className={POPOVER_CLASSES}>
      {children}
    </Popover>
  );
}

/** A filterable single-choice list. */
export function Combobox<T extends string>({
  label,
  options,
  value,
  onChange,
  placeholder,
  isDisabled,
}: ComboboxProps<T>) {
  const field = useFieldContext();
  // React Aria reports a generic Key; mapping it back through the options keeps `T`.
  const choose = (key: Key | null) => {
    const option = options.find((candidate) => candidate.value === key);
    if (option) onChange(option.value);
  };

  return (
    <AriaComboBox
      aria-label={label}
      aria-describedby={describedBy([field?.descriptionId, field?.errorId])}
      isInvalid={field?.isInvalid}
      value={value}
      onChange={choose}
      isDisabled={isDisabled}
      allowsEmptyCollection
      className="group w-full"
    >
      <Group className="relative block w-full">
        <Input placeholder={placeholder} className={INPUT_CLASSES} />
        <AriaButton className={CARET_CLASSES}>
          <Icon name="caret-down" />
        </AriaButton>
      </Group>
      <ComboboxPopover>
        <ListBox
          className={LIST_CLASSES}
          renderEmptyState={() => <p className={EMPTY_CLASSES}>{EMPTY_TEXT}</p>}
        >
          {options.map((option) => (
            <ComboboxOptionRow key={option.value} option={option} />
          ))}
        </ListBox>
      </ComboboxPopover>
    </AriaComboBox>
  );
}
