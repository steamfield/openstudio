/**
 * The numbers behind the embed-compare figure: the widths its draggable edge
 * offers and what a frame of fixed height does to a chart that is taller or shorter
 * than that height. Pure, so the sentences can be tested without a browser.
 */

/**
 * The width the fixed-height frame's height is measured at, once: the middle of the range, so
 * narrower pages crop the chart and wider ones leave the frame empty below it.
 */
export const MEASURED_WIDTH_PX = 720;
/** The narrowest and widest page the frame's edge offers. */
export const MIN_WIDTH_PX = 240;
export const MAX_WIDTH_PX = 960;
/** How far one arrow key press moves the edge; with Shift, five times that. */
export const KEY_STEP_PX = 10;

/** The room the draggable edge takes beside the frames, in px: 44 where the pointer is a finger. */
export const EDGE_PX = { fine: 16, coarse: 44 } as const;
/** The frame's rule on each side, outside the chart's width. */
export const FRAME_BORDER_PX = 2;

/** `value` held between `min` and `max`. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * The widest page that fits `available` px of column beside an edge of `edgePx`, held between the
 * least and greatest the figure offers; the greatest while the column is not yet measured.
 */
export function widestPage(available: number | null, edgePx: number): number {
  return available === null
    ? MAX_WIDTH_PX
    : clamp(available - edgePx - FRAME_BORDER_PX, MIN_WIDTH_PX, MAX_WIDTH_PX);
}

/**
 * The width a key press on the edge moves to, or null for a key the edge ignores. Arrows step by
 * `KEY_STEP_PX` (five times with Shift), Home and End go to the ends.
 */
export function widthAfterKey(
  key: string,
  shiftKey: boolean,
  current: number,
  widest: number,
): number | null {
  const step = shiftKey ? KEY_STEP_PX * 5 : KEY_STEP_PX;
  const target: Record<string, number> = {
    ArrowLeft: current - step,
    ArrowDown: current - step,
    ArrowRight: current + step,
    ArrowUp: current + step,
    Home: MIN_WIDTH_PX,
    End: widest,
  };
  const next = target[key];
  return next === undefined ? null : clamp(next, MIN_WIDTH_PX, widest);
}

/** How a fixed-height frame treats a chart of `natural` px in a frame of `fixed` px. */
export type FrameFit =
  | { kind: 'fits' }
  | { kind: 'cropped'; px: number }
  | { kind: 'gap'; px: number };

/** Whether the chart fills, overflows or underfills the frame, to the nearest pixel. */
export function frameFit(natural: number, fixed: number): FrameFit {
  const difference = Math.round(natural - fixed);
  if (difference > 0) return { kind: 'cropped', px: difference };
  if (difference < 0) return { kind: 'gap', px: -difference };
  return { kind: 'fits' };
}

/** The sentence under the fixed-height frame. */
export function fitSentence(fit: FrameFit): string {
  if (fit.kind === 'cropped') return `The bottom ${fit.px} px of the chart is cut off.`;
  if (fit.kind === 'gap') return `${fit.px} px of empty space under the chart.`;
  return 'The chart fits.';
}
