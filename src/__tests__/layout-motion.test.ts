import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../samples/patterns';
import {
  MOTION_OPTIONS,
  type MotionChoice,
  motionValue,
  withMotion,
} from '../steps/visualize/layout/motion';

function animated(animation: ChartSpec['animation']): ChartSpec {
  return { ...revenueSpec, animation };
}

describe('layout motion', () => {
  it('offers the presets, the standard timing and none', () => {
    expect(MOTION_OPTIONS.map((option) => [option.value, option.label])).toEqual([
      ['fluid', 'Fluid · continuous, bounded'],
      ['subtle', 'Subtle · quick and quiet'],
      ['default', 'Standard · classic timing'],
      ['off', 'Off'],
    ]);
  });

  it.each<[ChartSpec['animation'], MotionChoice]>([
    ['fluid', 'fluid'],
    [{ preset: 'subtle' }, 'subtle'],
    [true, 'default'],
    [false, 'off'],
    [undefined, 'off'],
  ])('reads %j as %s', (animation, choice) => {
    expect(motionValue(animated(animation))).toBe(choice);
  });

  it.each<[MotionChoice, ChartSpec['animation']]>([
    ['fluid', 'fluid'],
    ['subtle', 'subtle'],
    ['default', true],
    ['off', false],
  ])('writes %s as %j', (choice, animation) => {
    const next = withMotion(revenueSpec, choice);
    expect(next.animation).toEqual(animation);
    expect(motionValue(next)).toBe(choice);
  });
});
