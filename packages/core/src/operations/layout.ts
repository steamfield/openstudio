import type { ChartSpec } from '@opendata-ai/openchart-core';
import { updateSpec } from '../project';
import { chartOf } from '../spec-kind';
import { callInput, defineOperation, readBoolean, readOneOf } from './define';
import { type AnyOperationDef, OperationRefusedError } from './types';

/**
 * Operations for the Layout tab: motion, the theme logo and OpenChart attribution.
 * The registry imports this list; add an operation here and nowhere else.
 */

const MOTION_CHOICES = ['fluid', 'subtle', 'default', 'off'] as const;

/** A Motion choice: the fluid or subtle preset, the standard animation, or none. */
export type MotionChoice = (typeof MOTION_CHOICES)[number];

/** Sets the chart's animation to the choice used by the Layout tab. */
export function withMotion(chart: ChartSpec, value: MotionChoice): ChartSpec {
  if (value === 'off') return { ...chart, animation: false };
  if (value === 'default') return { ...chart, animation: true };
  return { ...chart, animation: value };
}

/** Every operation in this area, in the order the registry lists them. */
export const layoutOperations = [
  defineOperation({
    name: 'layout.setMotion',
    callInput: callInput<{ choice: MotionChoice }>(),
    parse: (input) => readOneOf(input, 'choice', MOTION_CHOICES),
    label: (choice) => `Set motion to ${choice === 'default' ? 'standard' : choice}`,
    run(project, choice) {
      const chart = chartOf(project.spec);
      if (!chart)
        throw new OperationRefusedError('Motion applies to charts. Choose a chart type first.');
      return updateSpec(project, withMotion(chart, choice));
    },
  }),
  defineOperation({
    name: 'layout.setLogo',
    callInput: callInput<{ show: boolean }>(),
    parse: (input) => readBoolean(input, 'show'),
    label: (show) => (show ? 'Show the logo' : 'Hide the logo'),
    run(project, show) {
      if (!project.spec.theme?.logo)
        throw new OperationRefusedError('This theme has no logo. Add one in Edit themes.');
      const { chrome: previous, ...spec } = project.spec;
      const { logo: _logo, ...chrome } = previous ?? {};
      if (!show) return updateSpec(project, { ...spec, chrome: { ...chrome, logo: false } });
      return updateSpec(project, Object.keys(chrome).length ? { ...spec, chrome } : spec);
    },
  }),
  defineOperation({
    name: 'layout.setWatermark',
    callInput: callInput<{ watermark: boolean }>(),
    parse: (input) => readBoolean(input, 'watermark'),
    label: (watermark) => `${watermark ? 'Show' : 'Hide'} the OpenChart attribution`,
    run: (project, watermark) => updateSpec(project, { ...project.spec, watermark }),
  }),
] as const satisfies readonly AnyOperationDef[];
