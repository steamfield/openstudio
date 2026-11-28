import type { ReactElement, ReactNode } from 'react';

/**
 * Popover: React Aria's DialogTrigger, Popover and Dialog, a non-modal panel
 * anchored to its trigger: `canvas` with a `line-strong` edge, `shadow-overlay`
 * and `radius-xs`, no entrance animation. Escape or a press outside closes it
 * and returns focus to the trigger.
 */

/** Props for {@link Popover}. */
export interface PopoverProps {
  /** The panel's accessible name, such as "Bar color". */
  label: string;
  /** The trigger, a {@link Button} with no `onPress`; the popover wires it. */
  trigger: ReactElement;
  /** The panel's content. */
  children: ReactNode;
}

/** A panel that opens from a trigger. */
export function Popover(_props: PopoverProps) {
  return <span data-stub="Popover" />;
}
