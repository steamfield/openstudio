/** Maps canvas parts to the Refine sections that can edit them. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { ChartRef } from '../../../core/chart-ref';
import type { RefineSection } from '../../../core/chart-types/types';

/** A section and optional row named by a canvas selection. @throws Never. */
export type RefineTarget =
  | { section: 'axes'; axis: 'x' | 'y' }
  | { section: 'colors'; series: string | null }
  | { section: 'legend' };

/** Finds the visible inspector target for a chart part. @throws {Error} Until the selection lane implements routing. */
export function refineTargetOf(
  _ref: ChartRef | null,
  _chart: ChartSpec,
  _sections: readonly RefineSection[],
): RefineTarget | null {
  throw new Error('not implemented');
}
