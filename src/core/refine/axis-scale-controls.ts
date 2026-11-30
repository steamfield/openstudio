/** Reads authored axis scale settings and bounds each operation's edits. */
import type { Axis } from '../operations/axes';
import type { RefineControl } from './controls';
import { axisConfigOf } from './readers';

/** Reads axis operation inputs and names the spec paths they may edit. @throws Never. */
export const AXIS_SCALE_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  'axis.setScaleType': {
    read: (chart, { axis }) => ({
      axis,
      type: chart.encoding[axis]?.scale?.type === 'log' ? 'log' : 'linear',
    }),
    touches: (_chart, { axis }) => [`/encoding/${axis}/scale/type`],
  } satisfies RefineControl<{ axis: Axis; type: 'linear' | 'log' }>,
  'axis.setTickStep': {
    read: (chart, { axis }) => {
      const step = axisConfigOf(chart.encoding[axis]).tickStep;
      return { axis, step: typeof step === 'number' ? step : null };
    },
    touches: (_chart, { axis }) => [
      `/encoding/${axis}/axis/tickCount`,
      `/encoding/${axis}/axis/tickStep`,
    ],
  } satisfies RefineControl<{ axis: Axis; step: number | null }>,
  'axis.setRange': {
    read: (chart, { axis }) => {
      const scale = chart.encoding[axis]?.scale;
      const domain = scale?.domain;
      const numericDomain =
        domain?.length === 2 && domain.every((end) => typeof end === 'number') ? domain : undefined;
      return {
        axis,
        min: scale?.domainMin ?? numericDomain?.[0] ?? null,
        max: scale?.domainMax ?? numericDomain?.[1] ?? null,
      };
    },
    touches: (_chart, { axis }) => [`/encoding/${axis}/scale`],
  } satisfies RefineControl<{ axis: Axis; min: number | null; max: number | null }>,
  'axis.setTickCount': {
    read: (chart, { axis }) => ({
      axis,
      count: axisConfigOf(chart.encoding[axis]).tickCount ?? null,
    }),
    touches: (_chart, { axis }) => [
      `/encoding/${axis}/axis/tickCount`,
      `/encoding/${axis}/axis/tickStep`,
    ],
  } satisfies RefineControl<{ axis: Axis; count: number | null }>,
  'axis.setGrid': {
    read: (chart, { axis }) => {
      const grid = axisConfigOf(chart.encoding[axis]).grid;
      return { axis, choice: grid === true ? 'on' : grid === false ? 'off' : 'auto' };
    },
    touches: (_chart, { axis }) => [`/encoding/${axis}/axis/grid`],
  } satisfies RefineControl<{ axis: Axis; choice: 'auto' | 'on' | 'off' }>,
  'axis.setAffixes': {
    read: (chart, { axis }) => {
      const config = axisConfigOf(chart.encoding[axis]);
      return { axis, prefix: config.labelPrefix ?? '', suffix: config.labelSuffix ?? '' };
    },
    touches: (_chart, { axis }) => [
      `/encoding/${axis}/axis/labelPrefix`,
      `/encoding/${axis}/axis/labelSuffix`,
    ],
  } satisfies RefineControl<{ axis: Axis; prefix: string; suffix: string }>,
  'axis.swap': {
    read: () => ({}),
    touches: () => ['/encoding/x', '/encoding/y'],
  },
};
