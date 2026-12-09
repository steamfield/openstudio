/**
 * The histogram's axis: where each break, midpoint and end sits, and which of their labels fit
 * along the plot's width without touching, on one row or, where two would touch, a second. Pure.
 */

import { tidyNumber } from '@openstudio/core/geography/equal-ranges';
import type { HistogramBin } from './scale-reading';

/** A value's place along the axis, as a share of the way from the lowest to the highest value. */
export interface AxisMark {
  value: number;
  at: number;
  kind: 'break' | 'midpoint' | 'end';
}

/** A mark's label as the axis draws it. */
export interface AxisLabel {
  value: number;
  at: number;
  kind: AxisMark['kind'];
  text: string;
  /** How the label sits on its mark: centered, or held inside the plot at either end. */
  anchor: 'start' | 'middle' | 'end';
  /** The row it is drawn on: the first, or the second when it would touch a label on the first. */
  row: 0 | 1;
}

/**
 * A label's width before its font can be measured: IBM Plex Mono at 12px (`type-data`) advances
 * 0.6em, 7.2px, a character. The axis lays labels out by measured widths once it can, since the
 * drawn advance differs by platform and font (Linux rounds it to 7px; a fallback font differs).
 */
export const estimatedLabelWidth = (text: string): number => text.length * 7.2;
/** The least room between two labels on a row, in pixels, so two numbers never read as one. */
const LABEL_GAP = 4;
const ROWS = [0, 1] as const;

/** The marks for `breaks`, the midpoint within the values, and the two ends when there are no breaks. */
export function axisMarks(
  bins: readonly HistogramBin[],
  breaks: readonly number[],
  midpoint?: number,
): AxisMark[] {
  const lowest = bins[0]?.lower ?? 0;
  const highest = bins.at(-1)?.upper ?? 0;
  const span = highest - lowest;
  const at = (value: number) =>
    span > 0 ? Math.min(1, Math.max(0, (value - lowest) / span)) : 0.5;
  // Equal counts over tied values can put two breaks at one value; that is one place on the axis.
  const marks: AxisMark[] = [...new Set(breaks)].map((value) => ({
    value,
    at: at(value),
    kind: 'break',
  }));
  if (midpoint !== undefined && midpoint >= lowest && midpoint <= highest)
    marks.push({ value: midpoint, at: at(midpoint), kind: 'midpoint' });
  if (breaks.length === 0 && bins.length > 0)
    marks.push(
      { value: tidyNumber(lowest), at: 0, kind: 'end' },
      ...(span > 0 ? [{ value: tidyNumber(highest), at: 1, kind: 'end' as const }] : []),
    );
  return marks.sort((a, b) => a.at - b.at);
}

/** Where a label of `width` pixels sits on a mark at `x` along a plot `plotWidth` wide. */
function placed(x: number, width: number, plotWidth: number) {
  const anchor: AxisLabel['anchor'] =
    x - width / 2 < 0 ? 'start' : x + width / 2 > plotWidth ? 'end' : 'middle';
  const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
  return { anchor, left, right: left + width };
}

/**
 * The labels that fit along a plot `plotWidth` pixels wide, none touching: the first and last
 * always, then a midpoint, then the rest from the left, each on the first row where it clears the
 * labels already there, and left out only when it touches one on both rows. A midpoint on a break
 * shares the break's label. `format` writes a value as the map's legend does, and `textWidth`
 * gives a label's drawn width in pixels.
 */
export function axisLabels(
  marks: readonly AxisMark[],
  plotWidth: number,
  format: (value: number) => string,
  textWidth: (text: string) => number = estimatedLabelWidth,
): AxisLabel[] {
  const distinct = marks.filter(
    (mark, index) => marks.findIndex(({ value }) => value === mark.value) === index,
  );
  const candidates = distinct.map((mark) => {
    const text = format(mark.value);
    return {
      ...mark,
      text,
      ...placed(mark.at * plotWidth, textWidth(text), plotWidth),
    };
  });
  const first = candidates[0];
  const last = candidates.at(-1);
  const order = [
    ...(first ? [first] : []),
    ...(last && last !== first ? [last] : []),
    ...candidates.filter((label) => label !== first && label !== last && label.kind === 'midpoint'),
    ...candidates.filter((label) => label !== first && label !== last && label.kind !== 'midpoint'),
  ];
  type Candidate = (typeof candidates)[number];
  const kept: (Candidate & { row: 0 | 1 })[] = [];
  const clears = (label: Candidate, row: 0 | 1) =>
    kept.every(
      (other) =>
        other.row !== row ||
        label.left >= other.right + LABEL_GAP ||
        label.right + LABEL_GAP <= other.left,
    );
  for (const label of order) {
    const row = ROWS.find((candidate) => clears(label, candidate));
    if (row !== undefined) kept.push({ ...label, row });
    // The two ends always show, even on a plot too narrow for both.
    else if (kept.length < 2) kept.push({ ...label, row: 0 });
  }
  return kept
    .sort((a, b) => a.at - b.at)
    .map(({ value, at, kind, text, anchor, row }) => ({ value, at, kind, text, anchor, row }));
}
