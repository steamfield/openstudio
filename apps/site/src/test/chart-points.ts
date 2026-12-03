/**
 * Where a reader would click on a mark OpenChart drew, for the landing demos'
 * browser tests. The tests find the mark by its accessible name (OpenChart
 * names each one, such as "Apple: line with 6 data points"); these only aim
 * the click, reading the mark's drawn geometry. Positions are relative to the
 * chart's top left, as `userEvent.click`'s `position` takes them.
 */

/** A click position inside an element, in CSS pixels from its top left. */
export type ClickPosition = { x: number; y: number };

/** The shape OpenChart drew for `mark`, the element its accessible name labels. */
function shapeOf(mark: Element): SVGGeometryElement {
  const shape = mark instanceof SVGGeometryElement ? mark : mark.querySelector('path');
  if (!(shape instanceof SVGGeometryElement)) {
    throw new Error(`The mark "${mark.getAttribute('aria-label')}" has no drawn shape.`);
  }
  return shape;
}

/** `point` in `shape`'s own coordinates, relative to `chart`'s top left. */
function relativeTo(chart: Element, shape: SVGGeometryElement, point: DOMPoint): ClickPosition {
  const onScreen = point.matrixTransform(shape.getScreenCTM() ?? new DOMMatrix());
  const origin = chart.getBoundingClientRect();
  return { x: onScreen.x - origin.left, y: onScreen.y - origin.top };
}

/**
 * The point `along` the line drawn for `mark`, from 0 (its first point) to 1
 * (its last). A line's ends are data points, which a click selects surely;
 * between them the chart picks the nearest point of any series.
 */
export function pointAlongLine(chart: Element, mark: Element, along: number): ClickPosition {
  const shape = shapeOf(mark);
  const point = shape.getPointAtLength(shape.getTotalLength() * along);
  return relativeTo(chart, shape, new DOMPoint(point.x, point.y));
}

/**
 * A point well inside the area drawn for `mark`: down the middle of its box,
 * the middle of the longest run of points inside its fill, so the click lands
 * on the area and not on its edge.
 */
export function pointInsideArea(chart: Element, mark: Element): ClickPosition {
  const shape = shapeOf(mark);
  const box = shape.getBBox();
  const x = box.x + box.width / 2;
  let best = { from: 0, length: 0 };
  let run = { from: 0, length: 0 };
  for (let y = box.y; y <= box.y + box.height; y += 1) {
    run = shape.isPointInFill(new DOMPoint(x, y))
      ? { from: run.length === 0 ? y : run.from, length: run.length + 1 }
      : { from: 0, length: 0 };
    if (run.length > best.length) best = run;
  }
  if (best.length === 0) {
    throw new Error(`The area "${mark.getAttribute('aria-label')}" has no fill at its middle.`);
  }
  return relativeTo(chart, shape, new DOMPoint(x, best.from + best.length / 2));
}
