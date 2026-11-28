/** Renders the chart settings in Refine. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { AxisSection } from './AxisSection';
import { ColorsSection } from './ColorsSection';
import { LabelsSection } from './LabelsSection';
import { MarkSection } from './MarkSection';
import { SortingSection } from './SortingSection';

/** Props for {@link ChartRefine}. */
export interface ChartRefineProps {
  /** The chart being refined. */
  chart: ChartSpec;
}

/** The chart Refine body. */
export function ChartRefine({ chart }: ChartRefineProps): JSX.Element {
  const hasCategories = [chart.encoding.x, chart.encoding.y].some(
    (channel) => channel?.type === 'nominal' || channel?.type === 'ordinal',
  );

  return (
    <div>
      <AxisSection chart={chart} axis="x" />
      <AxisSection chart={chart} axis="y" />
      <ColorsSection chart={chart} />
      <LabelsSection chart={chart} />
      <MarkSection chart={chart} />
      {hasCategories && <SortingSection chart={chart} />}
    </div>
  );
}
