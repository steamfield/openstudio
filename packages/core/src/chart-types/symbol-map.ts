/**
 * Build and fit behavior for the symbol map (RFC 08): a points layer over a loaded geography,
 * placed by latitude and longitude columns when the table has them, or at the centers of the
 * regions its places match (on the `Region id` column that matching writes) when it does not.
 */

import type { SupportedSpec } from '../spec-kind';
import type { BuildContext, ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

/** The symbol map implementation. Not in `BEHAVIORS` until its gallery id and metadata exist. */
export const symbolMapBehavior: ChartTypeBehavior = {
  /**
   * The reason a profile cannot make a symbol map, or undefined when it fits. A symbol map needs
   * a latitude and a longitude column, or a column of places to put symbols on.
   */
  fits(_profile: ColumnProfile): string | undefined {
    throw new Error('not implemented: symbolMapBehavior.fits');
  },
  /**
   * A map spec on `context.geography`'s `geo` with no region color, and a points layer placed by
   * the coordinate columns, or by `Region id` when the table has none, sized by the first numeric
   * column that is not a coordinate.
   * @throws {CompositionError} When the spec has no rows or no column to place symbols by.
   * @throws {Error} When `context.geography` is missing, which `chartType.choose` rules out
   * before it builds, so it is a bug rather than a refusal.
   */
  build(
    _spec: SupportedSpec,
    _assignment: ColumnAssignment,
    _context?: BuildContext,
  ): SupportedSpec {
    throw new Error('not implemented: symbolMapBehavior.build');
  },
};
