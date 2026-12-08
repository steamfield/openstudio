/**
 * The numbers behind the embed-compare figure: the widths its slider offers
 * and what a frame of fixed height does to a chart that is taller or shorter
 * than that height. Pure, so the sentences can be tested without a browser.
 */

/** The width the fixed-height frame's height is measured at, once: the widest page the slider offers, as a desktop embed is measured. */
export const MEASURED_WIDTH_PX = 480;
/** The narrowest and widest page the slider offers; two frames of the widest fit the blog's wide column. */
export const MIN_WIDTH_PX = 280;
export const MAX_WIDTH_PX = 480;
/** One slider step. */
export const STEP_PX = 10;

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
