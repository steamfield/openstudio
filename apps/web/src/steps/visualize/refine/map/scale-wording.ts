/**
 * The Color section's own words: the summary at its head, the sentences under the histogram, the
 * category note for a text value and the midpoint's help. Sentences that come from core (the data
 * checks and the operation's refusals) are shown as core wrote them and are never built here. Pure.
 */
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import { midpointOf } from './scale-choices';
import { classCounts, tidy } from './scale-reading';

/** `value` as the section writes numbers: without floating point noise or grouping. */
export function numberText(value: number): string {
  return String(tidy(value));
}

/**
 * `value` as an axis labels it: three significant digits, so a quantile break of 2.516 reads 2.52
 * as the map's legend shows it, and whole numbers from 100 up, so 18,734 stays 18734.
 */
export function axisText(value: number): string {
  if (Math.abs(value) >= 100) return String(Math.round(value));
  return String(Number(value.toPrecision(3)));
}

/** A count with its noun: "1 place", "17 places". */
function places(count: number): string {
  return `${count} ${count === 1 ? 'place' : 'places'}`;
}

/** Numbers as a sentence lists them: "3", "3 and 4", "3, 4 and 5". */
export function andList(values: readonly number[]): string {
  const words = values.map(numberText);
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** What the section's head says the map's color is, for a measure with values. */
export function scaleSummary(model: ColorScaleModel | undefined, draftPending: boolean): string {
  if (draftPending) return 'Not applied';
  if (!model) return 'Categories';
  if (model.mode === 'continuous')
    return model.midpoint === undefined
      ? 'Continuous'
      : `Diverging at ${numberText(model.midpoint)}`;
  if (model.method === 'custom') return `${model.breaks.length + 1} custom steps`;
  const split = model.method === 'quantile' ? 'equal counts' : 'equal ranges';
  return `${model.classes} steps, ${split}`;
}

/** The sentence under a scale with no classes: how many places and the range they span. */
function spanSentence(values: readonly number[]): string {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  if (lowest === highest) return `${places(values.length)}, all ${numberText(lowest)}.`;
  return `${places(values.length)}, ${numberText(lowest)} to ${numberText(highest)}.`;
}

/** The sentence under stepped classes: the count in each, or the two ends of custom breaks. */
function stepsSentence(
  values: readonly number[],
  breaks: readonly number[],
  method: 'equal' | 'quantile' | 'custom',
): string {
  const counts = classCounts(values, breaks);
  if (method === 'custom') {
    const first = breaks[0] as number;
    const last = breaks.at(-1) as number;
    return `Under ${numberText(first)}: ${places(counts[0] ?? 0)}. ${numberText(last)} and up: ${places(counts.at(-1) ?? 0)}.`;
  }
  const empty = counts.filter((count) => count === 0).length;
  const uneven = method === 'quantile' && new Set(counts).size > 1;
  const note =
    empty > 0
      ? ` ${empty} of the ${counts.length} steps hold no places, so the map shows ${counts.length - empty} colors.`
      : uneven
        ? ' Ties keep the counts from being equal.'
        : '';
  return `Places per step: ${counts.join(', ')}.${note}`;
}

/**
 * The sentence for a scale OpenChart draws in another number of steps than it asks for, the one
 * place the drawn count shows (the field and the summary keep the count asked for): an older map's
 * equal ranges it rounds, with Cut exact ranges beside it, or equal counts it splits at a midpoint.
 */
function drawnStepsSentence(method: 'equal' | 'quantile', drawn: number, asked: number): string {
  if (method === 'equal')
    return `OpenChart rounds this map's equal ranges, so it draws ${drawn} steps where the scale asks for ${asked}.`;
  return `OpenChart splits equal counts at the midpoint, so it draws ${drawn} steps where the scale asks for ${asked}.`;
}

/** The sentence about the dashed midpoint line: how many places fall on each side. */
function midpointSentence(values: readonly number[], midpoint: number): string {
  const below = values.filter((value) => value < midpoint).length;
  return `The dashed line is the midpoint: ${places(below)} below ${numberText(midpoint)}, ${values.length - below} at or above.`;
}

/**
 * The sentences under the histogram for `model` (as the spec writes it) over `values`, cut at
 * `breaks`; one per line. `drawnSteps` is the step count OpenChart draws, when it is not the count
 * asked for. A midpoint within the values takes the place of the span on a continuous scale and
 * follows the counts on a stepped one; a midpoint outside them gets no line, since its check says so.
 */
export function histogramSentences(
  values: readonly number[],
  model: ColorScaleModel,
  breaks: readonly number[],
  drawnSteps?: number,
): string[] {
  if (values.length === 0) return [];
  const rounded =
    model.mode === 'stepped' &&
    model.method !== 'custom' &&
    drawnSteps !== undefined &&
    model.classes !== drawnSteps
      ? [drawnStepsSentence(model.method, drawnSteps, model.classes)]
      : [];
  const midpoint = midpointOf(model);
  const centered =
    midpoint !== undefined && midpoint >= Math.min(...values) && midpoint <= Math.max(...values)
      ? [midpointSentence(values, midpoint)]
      : [];
  if (model.mode === 'stepped' && breaks.length > 0)
    return [stepsSentence(values, breaks, model.method), ...rounded, ...centered];
  return centered.length ? centered : [spanSentence(values)];
}

/** The note for a text value: each distinct value takes its own color. */
export function categoriesSentence(field: string, distinct: number): string {
  const values = distinct === 1 ? 'its 1 value gets' : `each of its ${distinct} values gets`;
  return `${field} is text, so ${values} its own color. Choose a number column for a scale.`;
}

/** The sentence for a measure with nothing to draw: no row has a value in it. */
export function noValuesSentence(field: string): string {
  return `No place has a ${field} value, so the map has nothing to color. Fill in ${field} on the Data step, or choose another Value.`;
}

/**
 * The Midpoint field's help, naming the two sides from the palette's name ("Red to blue": below
 * takes red, above takes blue), or in general words for a palette named otherwise.
 */
export function midpointHelp(paletteName: string): string {
  const sides = /^(\w+) to (\w+)$/.exec(paletteName);
  if (!sides) return 'Values above it take one end of the palette, values below it the other.';
  const [, low, high] = sides;
  return `Values above it take the ${high?.toLowerCase()} side of the palette, values below it the ${low?.toLowerCase()}.`;
}
