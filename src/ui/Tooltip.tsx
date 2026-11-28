import type { ReactElement } from 'react';

/**
 * Tooltip: React Aria's TooltipTrigger and Tooltip, an `ink` label with
 * `canvas` text and square corners. It appears on hover and on keyboard focus
 * of its trigger. It repeats a name; it never holds the only copy of one.
 */

/** Props for {@link Tooltip}. */
export interface TooltipProps {
  /** The tooltip text, such as the full text of a truncated label. */
  content: string;
  /** The trigger: a {@link Button} (or another focusable React Aria element). */
  children: ReactElement;
}

/** Wraps a trigger with a tooltip. */
export function Tooltip(_props: TooltipProps) {
  return <span data-stub="Tooltip" />;
}
