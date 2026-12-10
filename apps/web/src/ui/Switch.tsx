/**
 * Switch: React Aria's Switch, a square track filled with `ink` when on, beside
 * its label. The whole label row is the press target, `h-control` tall. Use it
 * for a setting that takes effect at once, such as "Show value labels".
 */

import { SwitchButton, SwitchField } from 'react-aria-components';
import { classes } from './classes';
import { useFieldContext } from './Field';

/** Props for {@link Switch}. */
export interface SwitchProps {
  /** The visible label and accessible name. */
  label: string;
  /** Whether it is on. */
  value: boolean;
  /** Called with the new state. */
  onChange: (value: boolean) => void;
  /** Disables the switch. */
  isDisabled?: boolean;
  /** The id of supplemental text that describes the switch. */
  'aria-describedby'?: string;
}

/** A switch with its label. */
export function Switch({
  label,
  value,
  onChange,
  isDisabled,
  'aria-describedby': describedBy,
}: SwitchProps) {
  const field = useFieldContext();
  const description = [describedBy, field?.descriptionId, field?.errorId].filter(Boolean).join(' ');
  return (
    <SwitchField
      isSelected={value}
      onChange={onChange}
      isDisabled={isDisabled}
      aria-describedby={description || undefined}
      isInvalid={field?.isInvalid}
      validationBehavior="aria"
      className="contents"
    >
      <SwitchButton className="group relative type-body inline-flex min-h-control w-fit max-w-full cursor-pointer items-center gap-2 text-ink data-disabled:cursor-not-allowed data-disabled:text-muted">
        <span
          aria-hidden="true"
          className={classes(
            'flex h-icon w-7 shrink-0 items-center rounded-xs border bg-canvas px-1',
            'transition-chrome',
            field?.isInvalid
              ? 'border-2 border-danger'
              : 'border-line-control group-data-hovered:not-group-data-selected:border-line-strong group-data-selected:not-group-data-disabled:border-ink',
            'group-data-selected:justify-end',
            'group-data-selected:not-group-data-disabled:bg-ink',
            'group-data-focus-visible:focus-ring',
            'group-data-disabled:border-line group-data-disabled:bg-panel',
          )}
        >
          <span className="size-2 bg-muted transition-chrome group-data-selected:not-group-data-disabled:bg-canvas" />
        </span>
        <span className="truncate" title={label}>
          {label}
        </span>
      </SwitchButton>
    </SwitchField>
  );
}
