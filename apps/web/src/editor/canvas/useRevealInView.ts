import { type RefObject, useEffect, useRef } from 'react';

/**
 * Brings the canvas back into view when a step reveals it. Below `lg` the page
 * scrolls as one column, and the Data step lays its body over the hidden canvas,
 * so pressing a control far down that body (a sample, say) leaves the page
 * scrolled past where the canvas reappears. The chart would then sit above the
 * viewport, and OpenChart holds its entrance until the chart is seen.
 */

/** Scrolls `ref` to the top of the viewport when `isHidden` turns false and its top is above it. */
export function useRevealInView(ref: RefObject<HTMLElement | null>, isHidden: boolean): void {
  const wasHidden = useRef(isHidden);
  useEffect(() => {
    const revealed = wasHidden.current && !isHidden;
    wasHidden.current = isHidden;
    const element = ref.current;
    if (!revealed || !element) return;
    if (element.getBoundingClientRect().top < 0) element.scrollIntoView({ block: 'start' });
  }, [ref, isHidden]);
}
