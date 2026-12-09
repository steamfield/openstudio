import { useContext, useMemo, useState } from 'react';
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
import { rankOptions } from './option-rank';
import type { SelectOption } from './Select';

/**
 * Combobox: React Aria's ComboBox, a text input with a caret whose listbox
 * opens on a click, on typing or on ArrowDown, never merely because the input
 * took focus, so tabbing through a column of them opens nothing. It narrows as
 * the author types, best match first (`rankOptions`). With no match the list
 * reads "No matches". Only a listed option can be chosen. Inside a
 * {@link Field} it takes the Field's help and error.
 */

/**
 * One choice in a {@link Combobox}: a Select option, plus `keywords` it is also
 * found by, such as a region's codes.
 */
export type ComboboxOption<T extends string> = SelectOption<T> & {
  keywords?: readonly string[];
};

/** Props for {@link Combobox}. */
export interface ComboboxProps<T extends string> {
  /** The input's accessible name, such as "Find a column". */
  label: string;
  /** The choices, in order; narrowed by their `label` and `keywords`. */
  options: readonly ComboboxOption<T>[];
  /** The chosen value, or null when nothing is chosen. */
  value: T | null;
  /** Called with the chosen value. */
  onChange: (value: T) => void;
  /** Muted input text while empty, such as "Column name". */
  placeholder?: string;
  /** Disables the input. */
  isDisabled?: boolean;
  /**
   * How typed text and options are folded before they are compared; lowercase without accents
   * unless given, such as core's `nameKey` for place names. Keep it the same function across
   * renders.
   */
  fold?: (text: string) => string;
}

const EMPTY_TEXT = 'No matches';

/**
 * The input carries the field look, with room on the right for the caret:
 * `line-control` edge, `line-strong` on hover, `danger` when the Field is invalid.
 */
const INPUT_CLASSES =
  'type-body h-control w-full rounded-xs border border-line-control bg-canvas pr-control pl-2 text-ink ' +
  'placeholder:text-muted transition-chrome ' +
  'data-hovered:border-line-strong group-data-invalid:border-danger ' +
  'data-focus-visible:focus-ring ' +
  'data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted';

/** The caret sits inside the input's right edge and opens the full list. */
const CARET_CLASSES =
  'absolute inset-y-0 right-0 flex w-control cursor-pointer items-center justify-center text-muted ' +
  'transition-chrome data-hovered:text-ink ' +
  'data-focus-visible:focus-ring ' +
  'data-disabled:cursor-not-allowed';

/**
 * Overlays are `canvas` with a `line-strong` edge, no entrance animation. The list stays below
 * its input, never over the rows above it, and scrolls within the room there.
 */
const POPOVER_CLASSES = 'min-w-(--trigger-width) overflow-y-auto overlay-frame';
const LIST_CLASSES = 'grid py-1 outline-none';
const EMPTY_CLASSES = 'type-body px-3 py-2 text-muted';

/**
 * Options are `control` height, so 44px on coarse pointers. The focused and the
 * chosen option take the `panel` fill; the chosen one is also weight 600 with a
 * check. A disabled option never looks chosen, even when it is the current
 * value, so the chosen styles apply only while the option is enabled.
 */
const OPTION_CLASSES =
  'option-row text-ink-2 data-focused:text-ink ' +
  'not-data-disabled:data-selected:bg-panel not-data-disabled:data-selected:type-body-strong ' +
  'not-data-disabled:data-selected:text-ink ' +
  'data-disabled:cursor-not-allowed data-disabled:bg-transparent ' +
  'data-disabled:text-muted';

const OPTION_ICON_CLASSES = 'flex text-muted';
const OPTION_META_CLASSES = 'type-data ml-auto pl-4 text-muted';
const OPTION_CHECK_CLASSES = 'ml-auto flex text-ink';

/** One listbox row: the type icon, the label, the muted meta and a check once chosen. */
function ComboboxOptionRow<T extends string>({ option }: { option: ComboboxOption<T> }) {
  return (
    <ListBoxItem
      id={option.value}
      textValue={option.label}
      isDisabled={option.isDisabled}
      className={OPTION_CLASSES}
    >
      {({ isSelected }) => (
        <>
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
          {isSelected && !option.isDisabled && (
            <span className={OPTION_CHECK_CLASSES}>
              <Icon name="check" />
            </span>
          )}
        </>
      )}
    </ListBoxItem>
  );
}

/** The input, which opens the whole list when pressed, as the caret does. */
function PressToOpenInput({ placeholder }: { placeholder?: string }) {
  const state = useContext(ComboBoxStateContext);
  return (
    <Input
      placeholder={placeholder}
      className={INPUT_CLASSES}
      onClick={() => {
        if (state && !state.isOpen) state.open(null, 'manual');
      }}
    />
  );
}

/** Joins the Field's help and error ids for `aria-describedby`, or undefined when there are none. */
function describedBy(ids: (string | undefined)[]): string | undefined {
  const present = ids.filter(Boolean);
  return present.length > 0 ? present.join(' ') : undefined;
}

/** A filterable single-choice list. */
export function Combobox<T extends string>({
  label,
  options,
  value,
  onChange,
  placeholder,
  isDisabled,
  fold,
}: ComboboxProps<T>) {
  const field = useFieldContext();
  // The text typed since the list opened; opening by a press or ArrowDown shows every option.
  const [query, setQuery] = useState('');
  const shown = useMemo(() => rankOptions(options, query, fold), [options, query, fold]);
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
      menuTrigger="input"
      onInputChange={setQuery}
      onOpenChange={(isOpen, trigger) => {
        if (isOpen && trigger !== 'input') setQuery('');
      }}
      defaultFilter={() => true}
      allowsEmptyCollection
      className="group w-full"
    >
      <Group className="relative block w-full">
        <PressToOpenInput placeholder={placeholder} />
        <AriaButton className={CARET_CLASSES}>
          <Icon name="caret-down" />
        </AriaButton>
      </Group>
      <Popover className={POPOVER_CLASSES} shouldFlip={false}>
        <ListBox
          className={LIST_CLASSES}
          renderEmptyState={() => <p className={EMPTY_CLASSES}>{EMPTY_TEXT}</p>}
        >
          {shown.map((option) => (
            <ComboboxOptionRow key={option.value} option={option} />
          ))}
        </ListBox>
      </Popover>
    </AriaComboBox>
  );
}
