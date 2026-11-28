import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { SelectOption } from '../../../ui';

/** The chart's "Motion" choice. Pure: no editor state, no DOM. */

/** A Motion choice: the fluid or subtle preset, the standard animation, or none. */
export type MotionChoice = 'fluid' | 'subtle' | 'default' | 'off';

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

/** `chart` animated as `value`: off is `false`, default `true`, a preset its name. */
export function withMotion(chart: ChartSpec, value: MotionChoice): ChartSpec {
  if (value === 'off') return { ...chart, animation: false };
  if (value === 'default') return { ...chart, animation: true };
  return { ...chart, animation: value };
}
