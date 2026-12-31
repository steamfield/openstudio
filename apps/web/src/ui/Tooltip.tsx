import type { ReactElement } from 'react';
import { Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';
import { renderOverlay } from './Overlay';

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

const TOOLTIP_OFFSET_PX = 4;

/** Wraps a trigger with a tooltip. */
export function Tooltip({ content, children }: TooltipProps) {
  return (
    <TooltipTrigger>
      {children}
      <AriaTooltip
        render={renderOverlay}
        offset={TOOLTIP_OFFSET_PX}
        className="overlay-motion type-caption rounded-none bg-ink px-2 py-1 text-canvas"
      >
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
