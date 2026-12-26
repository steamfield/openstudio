import type { ChartSpec } from '@opendata-ai/openchart-core';
import { type StudioProject, updateSpec } from '../project';
import { chartOf, mapOf, tableOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  readBoolean,
  readNullable,
  readNumber,
  readOneOf,
} from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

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

/** The heights an author can save on a chart or map, in pixels. */
export const CHART_HEIGHT_RANGE = { min: 200, max: 2400 } as const;

/** The smallest height for a chart split into small multiples, which a fixed height stops growing. */
export const FACET_HEIGHT_MIN = 320;

/** The smallest height `spec` accepts: higher for small multiples. */
export function minimumHeight(chart: ChartSpec | null): number {
  const { facet, row, column } = chart?.encoding ?? {};
  return facet || row || column ? FACET_HEIGHT_MIN : CHART_HEIGHT_RANGE.min;
}

/**
 * A table that just became a chart or map, at the height the context gives new ones. A chart that
 * already was one keeps its height, including an automatic one.
 */
export function atStartingHeight(
  before: StudioProject,
  after: StudioProject,
  height: number | undefined,
): StudioProject {
  const chart = chartOf(after.spec);
  const drawing = chart ?? mapOf(after.spec);
  if (height === undefined || !tableOf(before.spec) || !drawing || drawing.height !== undefined)
    return after;
  return updateSpec(after, { ...drawing, height: Math.max(height, minimumHeight(chart)) });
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
    name: 'layout.setHeight',
    callInput: callInput<{ height: number | null }>(),
    parse: (input) => readNullable(input, 'height', readNumber),
    label: (height) => (height === null ? 'Reset chart height' : 'Set chart height'),
    run(project, height) {
      const chart = chartOf(project.spec);
      const target = chart ?? mapOf(project.spec);
      if (!target)
        throw new OperationRefusedError('Tables grow with their rows, so they have no height.');
      if (height === null) {
        const next = { ...target };
        delete next.height;
        return updateSpec(project, next);
      }
      const min = minimumHeight(chart);
      if (!Number.isInteger(height) || height < min || height > CHART_HEIGHT_RANGE.max)
        throw new OperationInputError(
          `Use a whole number of pixels from ${min} to ${CHART_HEIGHT_RANGE.max} for the height.`,
        );
      return updateSpec(project, { ...target, height });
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
