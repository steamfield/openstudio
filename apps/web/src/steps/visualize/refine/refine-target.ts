/** Maps canvas parts to the Refine sections that can edit them. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { ChartRef } from '@openstudio/core/chart-ref';
import type { RefineSection } from '@openstudio/core/chart-types/types';
import { encodingRows } from '@openstudio/core/composition';
import { refineOf } from '@openstudio/core/refine/controls';
import { MAX_SERIES_ROWS } from '@openstudio/core/refine/readers';
import { seriesNames } from '@openstudio/core/series-style';

/** A section and optional row named by a canvas selection. @throws Never. */
export type RefineTarget =
  | { section: 'axes'; axis: 'x' | 'y' }
  | { section: 'colors'; series: string | null }
  | { section: 'legend' };

/**
 * Finds the visible inspector target for a chart part.
 * @param declarations - Reuses the renderer's control declarations when supplied.
 * @throws Error When chart transforms cannot prepare observations.
 */
export function refineTargetOf(
  ref: ChartRef | null,
  chart: ChartSpec,
  sections: readonly RefineSection[],
  declarations?: ReturnType<typeof refineOf>,
): RefineTarget | null {
  if (ref?.kind === 'axis' && sections.includes('axes')) return { section: 'axes', axis: ref.axis };
  if (ref?.kind === 'legend' && sections.includes('legend')) return { section: 'legend' };
  if (ref?.kind !== 'series' || !sections.includes('colors')) return null;
  const names = seriesNames(chart, encodingRows(chart));
  const hasRows = (declarations ?? refineOf(chart)).some(
    ({ section, operations }) =>
      section === 'colors' && operations.includes('colors.setSeriesColor'),
  );
  return {
    section: 'colors',
    series:
      hasRows && names.length <= MAX_SERIES_ROWS && names.includes(ref.name) ? ref.name : null,
  };
}
