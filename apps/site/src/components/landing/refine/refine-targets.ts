/**
 * Where each part the refine demo edits sits on the drawn chart, as a box in
 * the stage: the title's text, an axis's tick labels, a series' line. Read
 * from what OpenChart drew, after each draw.
 */

import { boxWithin, type TargetBox } from '../../shared/part-targets';
import { type Part, partKey } from './refine-states';

/** The union of the rects of `elements`, or null when there are none. */
function unionOf(elements: readonly Element[]): DOMRect | null {
  const rects = elements
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0);
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
}

/** The drawn elements of `part`: an axis by its labels, so its box leaves the plot to the lines. */
function elementsOf(svg: SVGSVGElement, part: Part): Element[] {
  if (part.kind === 'title')
    return [...svg.querySelectorAll('[data-chrome-key="title"]')].slice(0, 1);
  if (part.kind === 'axis') return [...svg.querySelectorAll(`[data-axis="${part.axis}"] text`)];
  return [...svg.querySelectorAll(`[data-series="${CSS.escape(part.name)}"]`)].slice(0, 1);
}

/** Each of `parts` that OpenChart drew, keyed by `partKey`, as a box inside `root`. */
export function measureParts(
  root: Element,
  svg: SVGSVGElement | null,
  parts: readonly Part[],
): Record<string, TargetBox> {
  const boxes: Record<string, TargetBox> = {};
  if (!svg) return boxes;
  for (const part of parts) {
    const rect = unionOf(elementsOf(svg, part));
    if (rect) boxes[partKey(part)] = boxWithin(root, rect);
  }
  return boxes;
}
