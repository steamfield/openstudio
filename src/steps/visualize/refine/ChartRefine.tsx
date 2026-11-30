/** Renders the chart settings in Refine. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { RefineSections } from './RefineSections';

/** Props for {@link ChartRefine}. @throws Never. */
export interface ChartRefineProps {
  /** The chart being refined. */
  chart: ChartSpec;
}

/** The chart Refine body. @throws Error When color resolution fails. */
export function ChartRefine({ chart }: ChartRefineProps): JSX.Element {
  return <RefineSections chart={chart} />;
}
