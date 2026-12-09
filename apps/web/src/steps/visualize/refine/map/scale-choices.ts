/**
 * The color scale each Color control asks for, worked out from the scale the map has now: the
 * model `map.setColorScale` receives when the author presses Continuous or Steps, picks how the
 * steps split, types a number of steps, a break or a midpoint. Every model here is one the
 * operation accepts: only a continuous scale and equal counts carry a midpoint, and custom steps
 * have at least two breaks. Pure.
 */
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import type { ColorScaleCall } from '@openstudio/core/operations/map-input';
import { roundBreaks, tidy } from './scale-reading';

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

/** `value` to three significant digits, as a break field shows it short. */
function threeDigits(value: number): number {
  return value === 0 ? 0 : Number(value.toPrecision(3));
}

/** One step of `value`'s third significant digit: 0.01 for 2.52, 1,000 for 580,000. */
function lastDigitStep(value: number): number {
  const magnitude = value === 0 ? 0 : Math.floor(Math.log10(Math.abs(value)));
  return 10 ** (magnitude - 2);
}

/**
 * `breaks` to three significant digits, still strictly ascending: a break that rounds onto the one
 * before it moves up by that one's last digit, so 2.516 and 2.519 read 2.52 and 2.53.
 */
export function roundedAscending(breaks: readonly number[]): number[] {
  const rounded: number[] = [];
  for (const value of breaks) {
    const previous = rounded.at(-1);
    const next = threeDigits(value);
    rounded.push(
      previous !== undefined && next <= previous ? tidy(previous + lastDigitStep(previous)) : next,
    );
  }
  return rounded;
}

/**
 * The stepped scale split by `method`, keeping the step count. Custom starts from the equal-count
 * breaks the map draws when there are as many as the steps need, rounded to three significant
 * digits so each field reads short, else from round breaks over `values`; never from the equal
 * ranges themselves, which would read back as equal ranges.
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
  const rounded =
    fromCounts && drawn.length === count - 1 && new Set(drawn).size === drawn.length
      ? roundedAscending(drawn)
      : undefined;
  const breaks = rounded && !isEqualRanges(rounded, values) ? rounded : roundBreaks(values, count);
  return { mode: 'stepped', method: 'custom', breaks };
}

/**
 * Whether `breaks` cut `values` into equal ranges exactly. Equal counts over evenly spread values
 * round onto the equal ranges, and custom breaks equal to them read back as equal ranges.
 */
function isEqualRanges(breaks: readonly number[], values: readonly number[]): boolean {
  if (values.length === 0) return false;
  const lowest = Math.min(...values);
  const width = (Math.max(...values) - lowest) / (breaks.length + 1);
  return breaks.every((value, index) => tidy(lowest + (index + 1) * width) === tidy(value));
}

/**
 * A break above `breaks` (ascending, at least one): the last one plus the interval below it,
 * rounded as a field shows it. When that passes the highest value it goes halfway from the last
 * break to the highest value instead, so the new step still holds places where it can.
 */
function breakAbove(breaks: readonly number[], values: readonly number[]): number {
  const last = breaks.at(-1) as number;
  const highest = values.length ? Math.max(...values) : last;
  const below = breaks.at(-2);
  const interval = below === undefined ? Math.abs(last) || 1 : last - below;
  const beyond = last + interval;
  const next = beyond > highest && highest > last ? (last + highest) / 2 : beyond;
  return roundedAscending([last, next])[1] as number;
}

/**
 * The stepped scale with `steps` steps. Custom breaks are kept: fewer steps drop breaks from the
 * top, more add breaks above the last at its last interval ({@link breakAbove}).
 */
export function withSteps(
  model: ColorScaleModel,
  steps: number,
  values: readonly number[],
): ColorScaleModel {
  if (model.mode === 'continuous') return model;
  if (model.method !== 'custom') return { ...model, classes: steps };
  const wanted = Math.max(steps, MIN_CUSTOM_STEPS) - 1;
  const breaks = model.breaks.slice(0, wanted);
  while (breaks.length < wanted) breaks.push(breakAbove(breaks, values));
  return { ...model, breaks };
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
