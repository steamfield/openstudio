/**
 * The Color section's own words: the summary at its head, the sentences under the histogram, the
 * category note for a text value and the midpoint's help. Sentences that come from core (the data
 * checks and the operation's refusals) are shown as core wrote them and are never built here. Pure.
 */
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import { tidyNumber } from '@openstudio/core/geography/equal-ranges';
import { andList, counted, groupedCount, groupedValue } from '@openstudio/core/geography/wording';
import { midpointOf } from './scale-choices';
import { classCounts } from './scale-reading';

/**
 * `value` as a number field shows it and a sentence about a break or midpoint writes it: without
 * floating point noise or grouping, so the sentence reads as the field the author typed in.
 */
export function numberText(value: number): string {
  return String(tidyNumber(value));
}

/** Breaks as a sentence lists them, written as their fields show them: "3, 4 and 5". */
export function breaksList(values: readonly number[]): string {
  return andList(values.map(numberText));
}

/** A count with its noun: "1 place", "1,700 places". */
function places(count: number): string {
  return `${groupedCount(count)} ${count === 1 ? 'place' : 'places'}`;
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
  if (lowest === highest) return `${places(values.length)}, all ${groupedValue(lowest)}.`;
  return `${places(values.length)}, ${groupedValue(lowest)} to ${groupedValue(highest)}.`;
}

/** True when two or more places share a value that sits on one of `breaks`. */
function tiedAtBreak(values: readonly number[], breaks: readonly number[]): boolean {
  return [...new Set(breaks)].some((cut) => values.filter((value) => value === cut).length > 1);
}

/**
 * Why equal counts come out uneven, the first that holds: rows off the map the steps are cut from,
 * places tied on a value at a break, or the split at the midpoint. Empty when none holds: the
 * places do not divide evenly into the steps, which needs no explaining.
 */
function unevenNote(
  values: readonly number[],
  breaks: readonly number[],
  offMapRows: number,
  midpoint: number | undefined,
): string {
  if (offMapRows > 0) {
    const rows = offMapRows === 1 ? '1 row' : `${groupedCount(offMapRows)} rows`;
    return ` The steps are cut from every row, including ${rows} not on the map, so the counts are not equal.`;
  }
  if (tiedAtBreak(values, breaks)) return ' Ties keep the counts from being equal.';
  if (midpoint !== undefined)
    return ' The split at the midpoint keeps the counts from being equal.';
  return '';
}

/**
 * The sentence under stepped classes: the count in each, or the two ends of custom breaks.
 * `offMapRows` are rows off the map the steps are still cut from, which unevens equal counts, as
 * do ties at a break and a `midpoint` split.
 */
function stepsSentence(
  values: readonly number[],
  breaks: readonly number[],
  method: 'equal' | 'quantile' | 'custom',
  offMapRows: number,
  midpoint: number | undefined,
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
      ? ` ${empty} of the ${counts.length} steps ${empty === 1 ? 'holds' : 'hold'} no places, so the map shows ${counted(counts.length - empty, 'color')}.`
      : uneven
        ? unevenNote(values, breaks, offMapRows, midpoint)
        : '';
  return `Places per step: ${counts.map(groupedCount).join(', ')}.${note}`;
}

/**
 * The sentence for a map drawn in another number of steps than its scale asks for, the one place
 * the drawn count shows (the field and the summary keep the count asked for): an older map's equal
 * ranges drawn rounded, with Cut exact ranges beside it, or equal counts split at a midpoint.
 */
function drawnStepsSentence(method: 'equal' | 'quantile', drawn: number, asked: number): string {
  const because =
    method === 'equal'
      ? "this older map's equal ranges are rounded"
      : 'equal counts split at the midpoint';
  return `The map draws ${drawn} steps where the scale asks for ${asked}, because ${because}.`;
}

/** The sentence about the dashed midpoint line: how many places fall on each side. */
function midpointSentence(values: readonly number[], midpoint: number): string {
  const below = values.filter((value) => value < midpoint).length;
  return `The dashed line is the midpoint: ${places(below)} below ${numberText(midpoint)}, ${groupedCount(values.length - below)} at or above.`;
}

/** What the map draws beyond its values and breaks, for {@link histogramSentences}. */
export interface DrawnScale {
  /** The step count the map draws, when it is not the count asked for. */
  drawnSteps?: number;
  /** Rows off the map OpenChart still cuts the steps from (`offMapRowsCut`). */
  offMapRows?: number;
}

/**
 * The sentences under the histogram for `model` (as the spec writes it) over `values`, cut at
 * `breaks`; one per line. `drawn` says how the map's steps differ from what was asked. A midpoint within the values takes the place of the span on a continuous scale and
 * follows the counts on a stepped one; a midpoint outside them gets no line, since its check says so.
 */
export function histogramSentences(
  values: readonly number[],
  model: ColorScaleModel,
  breaks: readonly number[],
  { drawnSteps, offMapRows = 0 }: DrawnScale = {},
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
    return [
      stepsSentence(values, breaks, model.method, offMapRows, midpoint),
      ...rounded,
      ...centered,
    ];
  return centered.length ? centered : [spanSentence(values)];
}

/** The note for a text value: each distinct value takes its own color. */
export function categoriesSentence(field: string, distinct: number): string {
  const values = distinct === 1 ? 'its 1 value gets' : `each of its ${distinct} values gets`;
  return `${field} is text, so ${values} its own color. Choose a number column for a scale.`;
}

/**
 * The line beside Split by after a press onto `method` ("Equal ranges", "Custom") removed the
 * author's `midpoint`, since only a continuous scale and equal counts take one.
 */
export function midpointRemovedSentence(method: string, midpoint: number): string {
  return `${method} has no midpoint, so the midpoint of ${numberText(midpoint)} was removed. Undo brings it back.`;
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
