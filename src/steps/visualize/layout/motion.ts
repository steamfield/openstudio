import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { MotionChoice } from '../../../core/operations/layout';
import type { SelectOption } from '../../../ui';

/** The chart's "Motion" choice. Pure: no editor state, no DOM. */

/** The motion choices and writer used by the Layout operation. */
export { type MotionChoice, withMotion } from '../../../core/operations/layout';

/**
 * fluid "Fluid · continuous, bounded", subtle "Subtle · quick and quiet",
 * default "Standard · classic timing", off "Off".
 */
export const MOTION_OPTIONS: readonly SelectOption<MotionChoice>[] = [
  { value: 'fluid', label: 'Fluid · continuous, bounded' },
  { value: 'subtle', label: 'Subtle · quick and quiet' },
  { value: 'default', label: 'Standard · classic timing' },
  { value: 'off', label: 'Off' },
];

/**
 * The chart's Motion choice: a preset string is itself, `{ preset }` its preset,
 * any other truthy animation `default`, and none `off`.
 */
export function motionValue(chart: ChartSpec): MotionChoice {
  const { animation } = chart;
  if (typeof animation === 'string') return animation;
  if (typeof animation === 'object' && animation.preset) return animation.preset;
  return animation ? 'default' : 'off';
}
