/**
 * Build and fit behavior for map types (RFC 08). The choropleth colors bundled or uploaded regions
 * by a value column, keyed on the `Region id` column that matching writes.
 */

import type { SupportedSpec } from '../spec-kind';
import type { BuildContext, ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

/** The choropleth implementation. Not in `BEHAVIORS` until its gallery id and metadata exist. */
export const choroplethBehavior: ChartTypeBehavior = {
  /**
   * The reason a profile cannot make a choropleth, or undefined when it fits.
   * A map needs at least a place column and a value column.
   */
  fits(_profile: ColumnProfile): string | undefined {
    throw new Error('not implemented: choroplethBehavior.fits');
  },
  /**
   * A map spec on `context.geography`'s `geo`, with `encoding.key` on `Region id` and
   * `encoding.color` on the value column. The match settings live on the project, not the spec.
   * @throws {CompositionError} When the spec has no rows or `context.geography` is missing.
   */
  build(
    _spec: SupportedSpec,
    _assignment: ColumnAssignment,
    _context?: BuildContext,
  ): SupportedSpec {
    throw new Error('not implemented: choroplethBehavior.build');
  },
};
