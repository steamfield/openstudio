import type { ReactElement, ReactNode } from 'react';
import { Tooltip as AriaTooltip, TooltipTrigger } from 'react-aria-components';
import { renderOverlay } from './Overlay';

/**
 * HoverCard: a read-only card of detail about its trigger, shown on hover and on keyboard focus
 * after a short delay, and closed by Escape or by pressing the trigger. It is a React Aria
 * tooltip drawn as a popover frame (`canvas`, `line-strong` edge, `shadow-overlay`). It holds no
 * controls, and nothing that needs fixing lives only in it: a warning stays on the page.
 */

/** Props for {@link HoverCard}. */
export interface HoverCardProps {
  /** The card's read-only content. */
  content: ReactNode;
  /** Prefer the side that leaves recovery actions in view. */
  placement?: 'bottom start' | 'left';
  /** The trigger: a {@link Button} (or another focusable React Aria element). */
  children: ReactElement;
}

const CARD_OFFSET_PX = 4;
const CARD_DELAY_MS = 400;

/** Wraps a trigger with a hover card. @throws Never. */
export function HoverCard({
  content,
  children,
  placement = 'bottom start',
}: HoverCardProps): ReactElement {
  return (
    <TooltipTrigger delay={CARD_DELAY_MS}>
      {children}
      <AriaTooltip
        render={renderOverlay}
        placement={placement}
        offset={CARD_OFFSET_PX}
        className="overlay-frame type-caption grid max-w-72 gap-2 p-3 text-ink"
      >
        {content}
      </AriaTooltip>
    </TooltipTrigger>
  );
}
