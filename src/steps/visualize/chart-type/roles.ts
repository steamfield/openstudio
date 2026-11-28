import type { CompositionRoles } from '../../../composition';

/**
 * Lane b. Whether the unfinished roles in the fields block still belong to the
 * chart. A draft is made from the chart's `defaultRoles`, its basis; once the
 * chart's own roles move away from that basis (a suggestion, Undo, a Refine
 * change), the draft is stale. Pure.
 */

/** Whether two role sets name the same fields. */
export function sameRoles(a: CompositionRoles, b: CompositionRoles): boolean {
  return a.x === b.x && a.y === b.y && a.series === b.series && a.end === b.end;
}

/**
 * The roles the fields block shows: the `draft` while the chart's current
 * `basis` is still the `draftBasis` the draft was made from, else `basis`.
 */
export function currentRoles(
  draft: CompositionRoles,
  draftBasis: CompositionRoles,
  basis: CompositionRoles,
): CompositionRoles {
  return sameRoles(draftBasis, basis) ? draft : basis;
}
