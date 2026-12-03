/**
 * How the publish frame follows the scroll, after the OpenChart site's
 * responsive frame (frame-scroll.ts and frame-scroll-trigger.ts there): a
 * ScrollTrigger reports how far the frame has travelled up the viewport, and
 * that progress picks one of the preview widths. The widths are the steps, so
 * the chart redraws twice on the way down (Desktop to Tablet, Tablet to Phone)
 * instead of on every frame. No pin and no spacer: the stage reserves the
 * tallest step's height (stage-width.ts), so the page keeps its height as the
 * frame steps.
 */
import type { MotionTools } from '../../../scripts/motion';

/**
 * Where the scroll drives the width: a wide, tall window and a mouse or
 * trackpad. Narrower windows show too little of the change, and on a coarse
 * pointer the toggle alone sets the width.
 */
export const FOLLOW_MEDIA = '(min-width: 1024px) and (min-height: 700px) and (pointer: fine)';

/** Progress 0 when the frame's top is 70% down the viewport, 1 when it is 12% down. */
const START = 'top 70%';
const END = 'top 12%';

/** Below this progress the frame holds its first width, so the reader sees Desktop first. */
const HOLD_FIRST_UNTIL = 0.15;
/** From this progress the frame holds its last width, so Phone stays a moment. */
const HOLD_LAST_FROM = 0.85;

/**
 * Which of `count` widths (widest first) the frame takes at scroll `progress`:
 * the first up to 0.15, the last from 0.85, and equal steps between.
 */
export function stepAtProgress(progress: number, count: number): number {
  const travel = (progress - HOLD_FIRST_UNTIL) / (HOLD_LAST_FROM - HOLD_FIRST_UNTIL);
  const step = Math.floor(Math.min(Math.max(travel, 0), 1) * count);
  return Math.min(step, count - 1);
}

/** Called with the scroll progress (0 to 1), or null when the scroll no longer drives the frame. */
export type ProgressListener = (progress: number | null) => void;

/** Links `frame`'s travel through the viewport to `onProgress` while FOLLOW_MEDIA matches. Returns the teardown. */
export function followFrameScroll(
  { gsap, ScrollTrigger }: MotionTools,
  frame: HTMLElement,
  onProgress: ProgressListener,
): () => void {
  const media = gsap.matchMedia();
  media.add(FOLLOW_MEDIA, () => {
    const trigger = ScrollTrigger.create({
      trigger: frame,
      start: START,
      end: END,
      invalidateOnRefresh: true,
      onUpdate: (self) => onProgress(self.progress),
      onRefresh: (self) => onProgress(self.progress),
    });
    // onUpdate fires only on a change, so a page loaded part-way down starts in place.
    onProgress(trigger.progress);
    return () => onProgress(null);
  });
  return () => media.revert();
}
