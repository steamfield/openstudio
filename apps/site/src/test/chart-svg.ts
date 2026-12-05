/**
 * The `<svg>` OpenChart drew a chart in. A chart's accessible name is on its
 * artwork, a `role="img"` group inside the SVG; the SVG itself carries the
 * chart's drawn size and viewBox, and holds the legend and controls OpenChart
 * keeps outside the artwork.
 */
export function chartSvg(drawing: Element): SVGSVGElement {
  const svg = drawing.closest('svg');
  if (!svg) throw new Error(`"${drawing.getAttribute('aria-label')}" is not inside an SVG.`);
  return svg;
}
