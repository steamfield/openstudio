/**
 * The color scale each Color control asks for, worked out from the scale the map has now: the
 * model `map.setColorScale` receives when the author presses Continuous or Steps, picks how the
 * steps split, types a number of steps, a break or a midpoint. Every model here is one the
 * operation accepts: only a continuous scale and equal counts carry a midpoint, and custom steps
 * have at least two breaks. Pure.
 */
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import type { ColorScaleCall } from '@openstudio/core/operations/map-input';
import { roundBreaks } from './scale-reading';

/** The step count Steps starts at, whatever the map had before. */
export const DEFAULT_STEPS = 5;
/** The most steps a stepped scale takes. */
export const MAX_STEPS = 9;
/** The fewest steps for equal ranges and equal counts. */
const MIN_STEPS = 2;
/** The fewest custom steps: `map.setColorScale` needs two breaks. */
const MIN_CUSTOM_STEPS = 3;

/** How a stepped scale splits the values, as the Split by control names it. */
export type SplitMethod = 'equal' | 'quantile' | 'custom';

/** The midpoint `model` carries, if any. */
export function midpointOf(model: ColorScaleModel): number | undefined {
  return 'midpoint' in model ? model.midpoint : undefined;
}

function centered(midpoint: number | undefined): { midpoint?: number } {
  return midpoint === undefined ? {} : { midpoint };
}

/** The number of steps a stepped model draws; undefined for a continuous one. */
export function stepsOf(model: ColorScaleModel): number | undefined {
  if (model.mode === 'continuous') return undefined;
  return model.method === 'custom' ? model.breaks.length + 1 : model.classes;
}

/**
 * `model` as the map draws it: a stepped scale split by equal ranges or counts takes as many steps
 * as `breaks` (the breaks drawn) cut, which an older map's rounded equal ranges can make fewer than
 * it asks for. Custom and continuous scales, and a scale with no breaks drawn, come back as is.
 */
export function asDrawn(model: ColorScaleModel, breaks: readonly number[]): ColorScaleModel {
  if (model.mode === 'continuous' || model.method === 'custom' || breaks.length === 0) return model;
  return { ...model, classes: breaks.length + 1 };
}

/** Whether `model` takes a midpoint: a continuous scale or equal counts. */
export function takesMidpoint(model: ColorScaleModel): boolean {
  return model.mode === 'continuous' || model.method === 'quantile';
}

/** The smallest step count the Number of steps field takes for `method`. */
export function minimumSteps(method: SplitMethod): number {
  return method === 'custom' ? MIN_CUSTOM_STEPS : MIN_STEPS;
}

/**
 * The scale after pressing Continuous or Steps. Steps always starts at five steps with equal
 * counts, so a scale switched back from Continuous never keeps a stale count. The midpoint stays.
 */
export function inMode(model: ColorScaleModel, mode: 'continuous' | 'stepped'): ColorScaleModel {
  const midpoint = centered(midpointOf(model));
  if (mode === 'continuous') return { mode, ...midpoint };
  return { mode, method: 'quantile', classes: DEFAULT_STEPS, ...midpoint };
}

/**
 * The stepped scale split by `method`, keeping the step count. Custom starts from the equal-count
 * breaks the map draws when there are as many as the steps need, else from round breaks over
 * `values`; never from the equal ranges themselves, which would read back as equal ranges.
 */
export function splitBy(
  model: ColorScaleModel,
  method: SplitMethod,
  values: readonly number[],
  drawn: readonly number[],
): ColorScaleModel {
  const steps = stepsOf(model) ?? DEFAULT_STEPS;
  if (method === 'quantile')
    return { mode: 'stepped', method, classes: steps, ...centered(midpointOf(model)) };
  if (method === 'equal') return { mode: 'stepped', method, classes: steps };
  const count = Math.max(steps, MIN_CUSTOM_STEPS);
  const fromCounts = model.mode === 'stepped' && model.method === 'quantile';
  const breaks =
    fromCounts && drawn.length === count - 1 && new Set(drawn).size === drawn.length
      ? [...drawn]
      : roundBreaks(values, count);
  return { mode: 'stepped', method: 'custom', breaks };
}

/** The stepped scale with `steps` steps, custom breaks set again at round numbers over `values`. */
export function withSteps(
  model: ColorScaleModel,
  steps: number,
  values: readonly number[],
): ColorScaleModel {
  if (model.mode === 'continuous') return model;
  if (model.method === 'custom')
    return { ...model, breaks: roundBreaks(values, Math.max(steps, MIN_CUSTOM_STEPS)) };
  return { ...model, classes: steps };
}

/** The scale centered on `midpoint`, or with no midpoint for null, where it takes one. */
export function withMidpoint(model: ColorScaleModel, midpoint: number | null): ColorScaleModel {
  if (!takesMidpoint(model) || (model.mode === 'stepped' && model.method === 'custom'))
    return model;
  const { midpoint: _previous, ...rest } = model;
  return midpoint === null ? rest : { ...rest, midpoint };
}

/** The custom scale with these breaks. */
export function withBreaks(breaks: readonly number[]): ColorScaleModel {
  return { mode: 'stepped', method: 'custom', breaks: [...breaks] };
}

/** The input `map.setColorScale` takes for `model`. */
export function colorScaleInput(model: ColorScaleModel): ColorScaleCall {
  return { ...model };
}
