/** Read-back values and edit boundaries for mark operations. */

import type { ChartRef } from '../chart-ref';
import type { RefineControl } from './controls';
import { valueAxisOf } from './orientation';
import { lineStyleOf, lineWidthOf, spacingOf, stackOf } from './readers';
/** Reads mark operation inputs and bounds their edits. @throws Never. */
export const MARK_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'lines.setInterpolation': {
    read: (chart) => {
      const curve =
        typeof chart.mark === 'object' && 'interpolate' in chart.mark
          ? chart.mark.interpolate
          : undefined;
      return { curve: curve === 'linear' || curve === 'step' ? curve : 'monotone' };
    },
    touches: (chart) => [typeof chart.mark === 'string' ? '/mark' : '/mark/interpolate'],
  },
  'lines.setPoints': {
    read: (chart) => {
      const point =
        typeof chart.mark === 'object' && 'point' in chart.mark ? chart.mark.point : undefined;
      return { choice: point === true ? 'all' : point === 'endpoints' ? 'endpoints' : 'none' };
    },
    touches: (chart) => [typeof chart.mark === 'string' ? '/mark' : '/mark/point', '/seriesStyles'],
  },
  'mark.setStack': {
    read: (chart) => ({ choice: stackOf(chart) }),
    touches: (chart) => {
      const axis = valueAxisOf(chart);
      return [
        `/encoding/${axis}/stack`,
        `/encoding/${axis}/format`,
        `/encoding/${axis}/axis/format`,
        `/encoding/${axis}/axis/labelPrefix`,
        `/encoding/${axis}/axis/labelSuffix`,
        '/labels',
        '/endpointLabels',
      ];
    },
  },
  'bars.setSpacing': {
    read: (chart) => ({ percent: spacingOf(chart) }),
    touches: (chart) => {
      const axis = valueAxisOf(chart) === 'x' ? 'y' : 'x';
      return [`/encoding/${axis}/scale/paddingInner`, `/encoding/${axis}/scale/padding`];
    },
  },
  'lines.setWidth': {
    read: (chart) => ({ width: lineWidthOf(chart) }),
    touches: () => ['/mark'],
  },
  'lines.setSeriesStyle': {
    read: (chart, input) => ({
      ref: input.ref,
      ...(input.lineStyle !== undefined && { lineStyle: lineStyleOf(chart, input.ref.name) }),
      ...(input.strokeWidth !== undefined && { strokeWidth: lineWidthOf(chart, input.ref.name) }),
    }),
    touches: (_chart, { ref }) => {
      const name = ref.name.replaceAll('~', '~0').replaceAll('/', '~1');
      return [`/seriesStyles/${name}`];
    },
  } satisfies RefineControl<{
    ref: Extract<ChartRef, { kind: 'series' }>;
    lineStyle?: 'solid' | 'dashed' | 'dotted';
    strokeWidth?: number;
  }>,
};
