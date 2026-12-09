/**
 * Finds what OpenChart 9.14 draws for a map, for the mount's tests. Regions and the tooltip are
 * found by role: a region is a `path` with role `listitem` named by its `aria-label`, and the
 * tooltip has role `tooltip`. Two things have no role, so this is the one place the mount's tests
 * query them by class: a symbol (`oc-map-point`, named by `aria-label` but with no role, so only
 * its class tells it from the region it stands on) and the size key (`oc-legend--size`, an
 * unlabelled group).
 */

/** The class OpenChart gives each symbol, which has no role to query by. */
const SYMBOL_CLASS = 'oc-map-point';
/** The class OpenChart gives the size key, which has no role or name to query by. */
const SIZE_KEY_CLASS = 'oc-legend--size';

/** Every region drawn inside `root`, in drawing order; with `withData`, only regions a row colors. */
export function regionMarks(root: ParentNode, { withData = false } = {}): SVGElement[] {
  const regions = [...root.querySelectorAll<SVGElement>('path[role="listitem"]')];
  return withData ? regions.filter((region) => !region.hasAttribute('data-nodata')) : regions;
}

/** Every symbol drawn inside `root`, in drawing order. */
export function symbolMarks(root: ParentNode): SVGElement[] {
  return [...root.querySelectorAll<SVGElement>(`.${SYMBOL_CLASS}`)];
}

/** The size key drawn inside `root`, or undefined when there is none. */
export function sizeKey(root: ParentNode): SVGElement | undefined {
  return root.querySelector<SVGElement>(`.${SIZE_KEY_CLASS}`) ?? undefined;
}

/** The map's tooltip element inside `root`, or undefined when there is none. */
export function tooltipOf(root: ParentNode): HTMLElement | undefined {
  return root.querySelector<HTMLElement>('[role="tooltip"]') ?? undefined;
}
