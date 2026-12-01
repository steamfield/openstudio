/** Reads the fill of the rectangle spanning a rendered SVG's viewBox. */
export function chartBackground(root: ParentNode): string {
  const svg = root.querySelector('svg');
  const bounds = svg
    ?.getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (!svg || !bounds || bounds.length !== 4 || bounds.some((value) => !Number.isFinite(value)))
    throw new Error('Visualization has no SVG with a valid viewBox.');
  const [x, y, width, height] = bounds;
  const rect = Array.from(svg.querySelectorAll('rect')).find(
    (element) =>
      Number(element.getAttribute('x') ?? 0) === x &&
      Number(element.getAttribute('y') ?? 0) === y &&
      Number(element.getAttribute('width')) === width &&
      Number(element.getAttribute('height')) === height,
  );
  const fill = rect?.getAttribute('fill');
  if (!fill) throw new Error('Visualization SVG has no filled rectangle spanning its viewBox.');
  return fill;
}
