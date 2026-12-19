import type { Ref } from 'react';
import {
  Button as AriaButton,
  Select as AriaSelect,
  type Key,
  ListBox,
  ListBoxItem,
  Popover,
  SelectValue,
  Text,
} from 'react-aria-components';
import { useFieldContext } from './Field';
import { Icon, type IconName } from './Icon';

/**
 * Select: React Aria's Select, a trigger with a `line-control` edge and a caret
 * that opens a listbox in a popover. The chosen option takes a `panel` fill,
 * weight 600 and a check. Inside a {@link Field} it takes the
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
  /** The visible button for a keyboard focus handoff. */
  triggerRef?: Ref<HTMLButtonElement>;
  /** The trigger's accessible name, such as "Measure" or "Preview through year". */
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
  /** The id of a note outside any Field that describes the select, read with the Field's help. */
  'aria-describedby'?: string;
}

/**
 * The trigger looks like an input: `line-control` edge, `line-strong` on hover
 * or while open, `danger` when the Field is invalid.
 */
const TRIGGER_CLASSES =
  'type-body flex h-control w-full cursor-pointer items-center justify-between gap-2 ' +
  'rounded-xs border border-line-control bg-canvas px-2 text-left text-ink ' +
  'transition-chrome ' +
  'data-hovered:border-line-strong aria-expanded:border-line-strong ' +
  'group-data-invalid:border-danger ' +
  'data-focus-visible:focus-ring ' +
  'data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted';

/** The trigger shows the chosen label as plain text, without the row's meta or check. */
const VALUE_CLASSES = 'min-w-0 truncate data-placeholder:text-muted';
const CARET_CLASSES = 'flex text-muted';

/** Overlays are `canvas` with a `line-strong` edge, no entrance animation. React Aria caps the height; the popover scrolls so a long list never spills over its trigger. */
const POPOVER_CLASSES = 'min-w-(--trigger-width) overflow-y-auto overlay-frame';
const LIST_CLASSES = 'grid py-1 outline-none';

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
function SelectOptionRow<T extends string>({ option }: { option: SelectOption<T> }) {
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
          {isSelected && (
            <span className={OPTION_CHECK_CLASSES}>
              <Icon name="check" />
            </span>
          )}
        </>
      )}
    </ListBoxItem>
  );
}

/** Joins the Field's help and error ids for `aria-describedby`, or undefined when there are none. */
function describedBy(ids: (string | undefined)[]): string | undefined {
  const present = ids.filter(Boolean);
  return present.length > 0 ? present.join(' ') : undefined;
}

/** A single-choice select. */
export function Select<T extends string>({
  label,
  triggerRef,
  options,
  value,
  onChange,
  placeholder,
  isDisabled,
  'aria-describedby': note,
}: SelectProps<T>) {
  const field = useFieldContext();
  // React Aria reports a generic Key; mapping it back through the options keeps `T`.
  const choose = (key: Key | null) => {
    const option = options.find((candidate) => candidate.value === key);
    if (option) onChange(option.value);
  };

  return (
    <AriaSelect
      aria-label={label}
      aria-describedby={describedBy([note, field?.descriptionId, field?.errorId])}
      isInvalid={field?.isInvalid}
      value={value}
      onChange={choose}
      placeholder={placeholder}
      isDisabled={isDisabled}
      className="group w-full"
    >
      <AriaButton ref={triggerRef} className={TRIGGER_CLASSES}>
        <SelectValue className={VALUE_CLASSES}>
          {({ isPlaceholder, selectedText, defaultChildren }) =>
            isPlaceholder ? defaultChildren : selectedText
          }
        </SelectValue>
        <span className={CARET_CLASSES}>
          <Icon name="caret-down" />
        </span>
      </AriaButton>
      <Popover className={POPOVER_CLASSES}>
        <ListBox className={LIST_CLASSES}>
          {options.map((option) => (
            <SelectOptionRow key={option.value} option={option} />
          ))}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
