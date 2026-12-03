/**
 * Where the annotate demo's press targets sit on the drawn chart, as boxes in
 * the island: a point on the highlighted series' line, its 2024 point, and
 * the note. Points come from OpenChart's layout (their final places, not
 * where a transition has them mid-way); the note from what OpenChart drew.
 */
import type { ChartLayout } from '@opendata-ai/openchart-core';
import { boxAroundPoint, boxWithin, type TargetBox } from '../refine/part-targets';

/** The side of a target over a point on a line, in CSS pixels. */
const POINT_TARGET = 28;

/** The boxes found on the chart: each is missing when the chart has no such part. */
export type AnnotateBoxes = { line?: TargetBox; point?: TargetBox; note?: TargetBox };

/** The drawn points of `series`'s line, first to last. */
function linePoints(layout: ChartLayout, series: string): { x: number; y: number }[] {
  for (const mark of layout.marks) {
    if (mark.type === 'line' && mark.seriesKey === series) return mark.points;
  }
  return [];
}

/** The boxes for `series` and the note `noteId` on the chart drawn into `svg`. */
export function measureAnnotateTargets(
  root: Element,
  svg: SVGSVGElement | null,
  layout: ChartLayout | null,
  series: string,
  noteId: string | null,
): AnnotateBoxes {
  if (!svg || !layout) return {};
  const points = linePoints(layout, series);
  const middle = points[Math.floor((points.length - 1) / 2)];
  const last = points.at(-1);
  const note = noteId
    ? svg.querySelector(`.oc-annotation-text[data-annotation-id="${CSS.escape(noteId)}"]`)
    : null;
  return {
    line: middle ? boxAroundPoint(root, svg, middle, POINT_TARGET) : undefined,
    point: last ? boxAroundPoint(root, svg, last, POINT_TARGET) : undefined,
    note: note ? boxWithin(root, note.getBoundingClientRect()) : undefined,
  };
}
