import type { Ref } from 'react';
import {
  Button as AriaButton,
  Select as AriaSelect,
  type Key,
  ListBox,
  SelectValue,
} from 'react-aria-components';
import { useFieldContext } from './Field';
import { Icon } from './Icon';
import { OverlayPopover } from './Overlay';
import { type SelectOption, SelectOptionRow } from './SelectOptionRow';

export type { SelectOption } from './SelectOptionRow';

/**
 * Select: React Aria's Select, a trigger with a `line-control` edge and a caret
 * that opens a listbox in a popover. The chosen option takes a `panel` fill,
 * weight 600 and a check. Inside a {@link Field} it takes the
 * Field's help and error.
 */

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

/** Overlays are `canvas` with a `line-strong` edge. React Aria caps the height; the popover scrolls so a long list never spills over its trigger. */
const POPOVER_CLASSES = 'min-w-(--trigger-width) overflow-y-auto';
const LIST_CLASSES = 'grid py-1 outline-none';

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
      <OverlayPopover className={POPOVER_CLASSES}>
        <ListBox className={LIST_CLASSES}>
          {options.map((option) => (
            <SelectOptionRow key={option.value} option={option} />
          ))}
        </ListBox>
      </OverlayPopover>
    </AriaSelect>
  );
}
