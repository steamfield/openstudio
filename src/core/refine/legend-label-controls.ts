/** Refine controls for legend-label-controls. */
import type { ChartSpec, LegendPosition } from '@opendata-ai/openchart-core';
import type { RefineControl } from './controls';
/** Reads legend operation inputs and bounds their edits. @throws Never. */
export const LEGEND_LABEL_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'labels.setFormat': {
    read() {
      throw new Error('not implemented');
    },
    touches() {
      throw new Error('not implemented');
    },
  },
  'labels.setPlacement': {
    read() {
      throw new Error('not implemented');
    },
    touches() {
      throw new Error('not implemented');
    },
  },
  'legend.setPosition': {
    read: (chart: ChartSpec) => ({ position: legendPositionOf(chart) }),
    touches: () => ['/legend/position'],
  },
  'legend.setShown': {
    read: (chart: ChartSpec) => ({ choice: legendShownOf(chart) }),
    touches: () => ['/legend/show', '/encoding/color/legend'],
  },
};

/** Reads legend placement. @throws Never. */
export function legendPositionOf(chart: ChartSpec): LegendPosition | 'auto' {
  return chart.legend?.position ?? 'auto';
}
/** Reads legend visibility. @throws Never. */
export function legendShownOf(chart: ChartSpec): 'auto' | 'on' | 'off' {
  const color = chart.encoding.color;
  if (chart.legend?.show === false || (color && 'field' in color && color.legend === null))
    return 'off';
  return chart.legend?.show === true ? 'on' : 'auto';
}
