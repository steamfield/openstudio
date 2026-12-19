/**
 * Checkbox: React Aria's Checkbox, a 16px box filled with `ink` when checked,
 * beside its label. The whole label row is the press target, `h-control` tall,
 * so the box is easy to hit on touch.
 */

import { useId } from 'react';
import { Checkbox as AriaCheckbox } from 'react-aria-components';
import { classes } from './classes';
import { Icon } from './Icon';

/** Props for {@link Checkbox}. */
export interface CheckboxProps {
  /** The visible label and accessible name, such as "Thousands separator". */
  label: string;
  /** Supplemental result or help, linked as the checkbox description. */
  description?: string;
  /** Whether it is checked. */
  value: boolean;
  /** Shows that only some items in a group are selected. */
  isIndeterminate?: boolean;
  /** Called with the new checked state. */
  onChange: (value: boolean) => void;
  /** Disables the checkbox. */
  isDisabled?: boolean;
  /**
   * Draws only the box, keeping `label` as the accessible name, for a row whose own text already
   * says what the box does, such as "Show Price" beside a column's heading.
   */
  hideLabel?: boolean;
}

/** A checkbox with its label. */
export function Checkbox({
  label,
  description,
  value,
  onChange,
  isDisabled,
  isIndeterminate,
  hideLabel,
}: CheckboxProps) {
  const descriptionId = useId();
  return (
    <>
      <AriaCheckbox
        aria-describedby={description ? descriptionId : undefined}
        isSelected={value}
        isIndeterminate={isIndeterminate}
        onChange={onChange}
        isDisabled={isDisabled}
        aria-label={hideLabel ? label : undefined}
        className="group relative type-body inline-flex min-h-control w-fit max-w-full cursor-pointer items-center gap-2 text-ink data-disabled:cursor-not-allowed data-disabled:text-muted"
      >
        <span
          aria-hidden="true"
          className={classes(
            'grid size-icon shrink-0 place-content-center rounded-xs border border-line-control bg-canvas text-canvas [&>svg]:size-3',
            'transition-chrome',
            'group-data-hovered:not-group-data-selected:border-line-strong',
            'group-data-selected:not-group-data-disabled:border-ink group-data-selected:not-group-data-disabled:bg-ink',
            'group-data-indeterminate:border-ink group-data-indeterminate:bg-ink',
            'group-data-focus-visible:focus-ring',
            'group-data-disabled:border-line group-data-disabled:bg-panel group-data-disabled:text-muted',
          )}
        >
          {isIndeterminate ? <Icon name="minus" /> : value && <Icon name="check" />}
        </span>
        {!hideLabel && (
          <span className="truncate" title={label}>
            {label}
          </span>
        )}
      </AriaCheckbox>
      {description && (
        <p id={descriptionId} className="type-caption text-muted">
          {description}
        </p>
      )}
    </>
  );
}
