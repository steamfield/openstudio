/**
 * Switch: React Aria's Switch, a square track filled with `ink` when on, beside
 * its label. The whole label row is the press target, `h-control` tall. Use it
 * for a setting that takes effect at once, such as "Show value labels".
 */

import { Switch as AriaSwitch } from 'react-aria-components';
import { classes } from './classes';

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
}

/** A switch with its label. */
export function Switch({ label, value, onChange, isDisabled }: SwitchProps) {
  return (
    <AriaSwitch
      isSelected={value}
      onChange={onChange}
      isDisabled={isDisabled}
      className="group type-body inline-flex min-h-control w-fit max-w-full cursor-pointer items-center gap-2 text-ink data-disabled:cursor-not-allowed data-disabled:text-muted"
    >
      <span
        aria-hidden="true"
        className={classes(
          'flex h-icon w-7 shrink-0 items-center rounded-xs border border-line-control bg-canvas px-1',
          'transition-[background-color,border-color] duration-fast ease-out motion-reduce:transition-none',
          'group-data-hovered:not-group-data-selected:border-line-strong group-data-selected:justify-end',
          'group-data-selected:not-group-data-disabled:border-ink group-data-selected:not-group-data-disabled:bg-ink',
          'group-data-focus-visible:outline-2 group-data-focus-visible:outline-offset-2 group-data-focus-visible:outline-accent',
          'group-data-disabled:border-line group-data-disabled:bg-panel',
        )}
      >
        <span className="size-2 bg-muted transition-colors duration-fast ease-out group-data-selected:not-group-data-disabled:bg-canvas motion-reduce:transition-none" />
      </span>
      <span className="truncate" title={label}>
        {label}
      </span>
    </AriaSwitch>
  );
}
