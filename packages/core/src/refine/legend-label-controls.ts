/** Read-back values and edit boundaries for legend and label operations. */
import type { ChartSpec, LegendPosition } from '@opendata-ai/openchart-core';
import type { RefineControl } from './controls';
import { labelAffixesOf, labelPlacementOf } from './readers';
/** Reads legend operation inputs and bounds their edits. @throws Never. */
export const LEGEND_LABEL_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'labels.setHighlightedOnly': {
    read: (chart) => ({
      on: typeof chart.labels === 'object' && chart.labels.highlightedOnly === true,
    }),
    touches: (chart) => [typeof chart.labels === 'boolean' ? '/labels' : '/labels/highlightedOnly'],
  },
  'labels.setEndpointAffixes': {
    read: (chart) => ({
      prefix: typeof chart.endpointLabels === 'object' ? (chart.endpointLabels.prefix ?? '') : '',
      suffix: typeof chart.endpointLabels === 'object' ? (chart.endpointLabels.suffix ?? '') : '',
    }),
    touches: (chart) =>
      typeof chart.endpointLabels === 'boolean'
        ? ['/endpointLabels']
        : ['/endpointLabels/prefix', '/endpointLabels/suffix'],
  },
  'labels.setFormat': {
    read: (chart, input) => {
      const authored = labelAffixesOf(chart);
      const fields: { format?: string; prefix?: string; suffix?: string } = {};
      for (const key of ['format', 'prefix', 'suffix'] as const)
        if (input[key] !== undefined) fields[key] = authored[key] ?? '';
      return fields;
    },
    touches: () => ['/labels/format', '/labels/prefix', '/labels/suffix'],
  } satisfies RefineControl<{ format?: string; prefix?: string; suffix?: string }>,
  'labels.setPlacement': {
    read: (chart) => ({ placement: labelPlacementOf(chart) }),
    touches: () => ['/labels/placement'],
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
