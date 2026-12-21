/**
 * Where the annotate demo's press targets sit on the drawn chart, as boxes in
 * the stage: a point on the highlighted series' line, its 2024 point, and
 * the note. Points come from OpenChart's layout (their final places, not
 * where a transition has them mid-way); the note from what OpenChart drew.
 */

import type { ChartLayout } from '@opendata-ai/openchart-core';
import { boxAroundPoint, boxWithin, type TargetBox } from '../../../demo';

/** The side of a target over a point on a line, in CSS pixels: 44 where the pointer is a finger. */
export function pointTargetSize(coarsePointer: boolean): number {
  return coarsePointer ? 44 : 28;
}

/** The boxes found on the chart: each is missing when the chart has no such part. */
export type AnnotateBoxes = { line?: TargetBox; point?: TargetBox; note?: TargetBox };

/** The drawn points of `series`'s line, first to last. */
function linePoints(layout: ChartLayout, series: string): { x: number; y: number }[] {
  for (const mark of layout.marks) {
    if (mark.type === 'line' && mark.seriesKey === series) return mark.points;
  }
  return [];
}

/**
 * The boxes for `series` and the note `noteId` on the chart drawn into `svg`,
 * inside `root`; a target over a point is `pointSize` pixels square.
 */
export function measureAnnotateTargets(
  root: Element,
  svg: SVGSVGElement | null,
  layout: ChartLayout | null,
  series: string,
  noteId: string | null,
  pointSize: number,
): AnnotateBoxes {
  if (!svg || !layout) return {};
  const points = linePoints(layout, series);
  const middle = points[Math.floor((points.length - 1) / 2)];
  const last = points.at(-1);
  const note = noteId
    ? svg.querySelector(
        `.oc-annotation-text[data-annotation-id="${CSS.escape(noteId)}"] .oc-annotation-label`,
      )
    : null;
  return {
    line: middle ? boxAroundPoint(root, svg, middle, pointSize) : undefined,
    point: last ? boxAroundPoint(root, svg, last, pointSize) : undefined,
    note: note ? boxWithin(root, note.getBoundingClientRect()) : undefined,
  };
}
