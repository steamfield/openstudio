import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { SelectOption } from '../../../ui';

/**
 * Lane e. The chart's "Motion" choice. Pure: ports Inspector.tsx:199-238. The
 * option list is declared with its final type; lane e fills it.
 */

/** A Motion choice: the fluid or subtle preset, the standard animation, or none. */
export type MotionChoice = 'fluid' | 'subtle' | 'default' | 'off';

/**
 * fluid "Fluid · continuous, bounded", subtle "Subtle · quick and quiet",
 * default "Standard · classic timing", off "Off".
 */
export const MOTION_OPTIONS: readonly SelectOption<MotionChoice>[] = [];

/**
 * The chart's Motion choice: a preset string is itself, `{ preset }` its preset,
 * any other truthy animation `default`, and none `off`.
 */
export function motionValue(chart: ChartSpec): MotionChoice {
  void chart;
  throw new Error('not implemented');
}

/** `chart` animated as `value`: off is `false`, default `true`, a preset its name. */
export function withMotion(chart: ChartSpec, value: MotionChoice): ChartSpec {
  void chart;
  void value;
  throw new Error('not implemented');
}
