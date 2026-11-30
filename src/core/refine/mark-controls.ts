/** Read-back values and edit boundaries for mark operations. */

import type { ChartRef } from '../chart-ref';
import type { RefineControl } from './controls';
import { lineStyleOf, lineWidthOf, spacingOf, stackOf } from './readers';
/** Reads mark operation inputs and bounds their edits. @throws Never. */
export const MARK_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'lines.setInterpolation': { read: () => ({ curve: 'monotone' }), touches: () => [] },
  'lines.setPoints': { read: () => ({ choice: 'none' }), touches: () => [] },
  'mark.setStack': {
    read: (chart) => ({ choice: stackOf(chart) }),
    touches: (chart) => {
      const axis =
        chart.encoding.x?.type === 'quantitative' && chart.encoding.y?.type !== 'quantitative'
          ? 'x'
          : 'y';
      return [`/encoding/${axis}/stack`, `/encoding/${axis}/axis/format`];
    },
  },
  'bars.setSpacing': {
    read: (chart) => ({ percent: spacingOf(chart) }),
    touches: (chart) => {
      const axis =
        chart.encoding.x?.type === 'quantitative' && chart.encoding.y?.type !== 'quantitative'
          ? 'y'
          : 'x';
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
