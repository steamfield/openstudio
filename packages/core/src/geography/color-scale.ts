/**
 * The color scale model Refine edits for a map (continuous or stepped, the step method, class
 * count, custom breaks and a diverging midpoint), read from and written to the spec's
 * `encoding.color.scale`. Pure.
 *
 * A stepped scale keeps its class count as the length of `scale.range`, one color per class drawn
 * from the palette, with `scheme` kept beside it so the palette still names itself. OpenChart uses
 * an explicit range over the scheme, so a palette change must write the range again.
 *
 * Equal ranges are written as a `threshold` scale over breaks core computes from the rows the map
 * colors (`equal-ranges.ts`), so the map draws exactly the classes asked for. Where a row the map
 * does not color holds a value, the other scales get their ends or breaks from core too
 * (`scale-rows.ts`), so that row cannot stretch them.
 */
import { type GeoMapSpec, resolveSchemeName, resolveTheme } from '@opendata-ai/openchart-core';
import { colorMeasureValues } from './colored-rows';
import { areEqualCountBreaks, areEqualRangeBreaks } from './equal-ranges';
import { rowScaleSettings } from './scale-rows';

/**
 * How a map's numeric measure maps to color. Continuous is a linear gradient; stepped equal is a
 * `threshold` scale at equal-range breaks over the map's values, quantile OpenChart's `quantile`,
 * and custom a `threshold` with `breaks` as the domain. `midpoint` sets the diverging palette's
 * center (`domainMid`) of a continuous scale or equal counts; OpenChart draws threshold breaks
 * without one.
 */
export type ColorScaleModel =
  | { mode: 'continuous'; midpoint?: number }
  | { mode: 'stepped'; method: 'equal' | 'quantile'; classes: number; midpoint?: number }
  | { mode: 'stepped'; method: 'custom'; breaks: number[] };

type ColorChannel = NonNullable<GeoMapSpec['encoding']['color']>;
type ColorScale = NonNullable<ColorChannel['scale']>;

/**
 * The class count OpenChart asks for on a stepped scale that names no colors of its own. Its round
 * breaks may draw one more or fewer; Refine's caption says when they do.
 */
const ENGINE_DEFAULT_CLASSES = 5;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function midpointOf(scale: ColorScale): { midpoint?: number } {
  return typeof scale.domainMid === 'number' ? { midpoint: scale.domainMid } : {};
}

function numbersOf(values: unknown): number[] {
  return Array.isArray(values) ? values.filter((value) => typeof value === 'number') : [];
}

/** The scale types OpenChart draws a map's color with as a ramp; it classes every other type. */
const CONTINUOUS_TYPES: readonly unknown[] = ['linear', 'log', 'sqrt', 'pow'];

/**
 * The model behind `map`'s color scale, or undefined when the measure is text (no numeric scale).
 * It reads what OpenChart draws: threshold breaks that cut the values the map colors into equal
 * ranges read as equal ranges, into equal counts as equal counts, and any other breaks as custom;
 * a scale with no type, or a type the engine ignores on a map, is classed by OpenChart in rounded
 * equal ranges, like `quantize`.
 */
export function readColorScale(map: GeoMapSpec): ColorScaleModel | undefined {
  const color = map.encoding.color;
  if (color?.type !== 'quantitative') return undefined;
  const scale: ColorScale = color.scale ?? {};
  if (CONTINUOUS_TYPES.includes(scale.type)) return { mode: 'continuous', ...midpointOf(scale) };
  if (scale.type === 'threshold') {
    const breaks = numbersOf(scale.domain);
    const values = colorMeasureValues(map);
    const classes = breaks.length + 1;
    if (areEqualRangeBreaks(values, breaks)) return { mode: 'stepped', method: 'equal', classes };
    if (areEqualCountBreaks(values, breaks))
      return { mode: 'stepped', method: 'quantile', classes };
    return { mode: 'stepped', method: 'custom', breaks };
  }
  return {
    mode: 'stepped',
    method: scale.type === 'quantile' ? 'quantile' : 'equal',
    classes: scale.range?.length ?? ENGINE_DEFAULT_CLASSES,
    ...midpointOf(scale),
  };
}

/** The palette's color stops: the named scheme, or the theme's default sequential ramp. */
function paletteStops(map: GeoMapSpec, scheme: string | undefined): string[] {
  const named = scheme === undefined ? undefined : resolveSchemeName(scheme);
  if (named) return named;
  const { sequential, defaultSequential } = resolveTheme(map.theme).colors;
  return sequential[defaultSequential] ?? Object.values(sequential)[0] ?? [];
}

function channelsOf(hex: string): [number, number, number] {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as [
    number,
    number,
    number,
  ];
}

function hexOf(channels: readonly number[]): string {
  return `#${channels.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
}

/** The color a fraction `at` of the way along `stops`, mixed in RGB between its two neighbors. */
function colorAlong(stops: readonly string[], at: number): string {
  const position = at * (stops.length - 1);
  const lower = Math.floor(position);
  const from = stops[lower] ?? '';
  const to = stops[Math.min(lower + 1, stops.length - 1)] ?? from;
  if (!HEX_COLOR.test(from) || !HEX_COLOR.test(to)) return from;
  const share = position - lower;
  const [a, b] = [channelsOf(from), channelsOf(to)];
  return hexOf(a.map((channel, index) => channel + ((b[index] ?? channel) - channel) * share));
}

/**
 * `count` colors evenly along the palette, from its first stop to its last. Palettes have six or
 * seven stops and a map may have nine classes, so colors between stops are mixed rather than
 * repeated, which would give two classes one color.
 */
function classColors(stops: readonly string[], count: number): string[] {
  if (stops.length === 0) return [];
  return Array.from({ length: count }, (_, index) =>
    colorAlong(stops, count === 1 ? 1 : index / (count - 1)),
  );
}

/** The scale settings the model does not own, such as `scheme`, `reverse` or `nice`. */
function unmodeledSettings(scale: ColorScale | undefined): ColorScale {
  const {
    type: _type,
    range: _range,
    domain: _domain,
    domainMid: _domainMid,
    ...rest
  } = scale ?? {};
  return rest;
}

function scaleFor(map: GeoMapSpec, kept: ColorScale, model: ColorScaleModel): ColorScale {
  const rows = rowScaleSettings(map, model);
  if (model.mode === 'continuous')
    return { ...kept, type: 'linear', ...rows, ...domainMidOf(model.midpoint) };
  const classes = model.method === 'custom' ? model.breaks.length + 1 : model.classes;
  const range = classColors(paletteStops(map, kept.scheme), classes);
  // OpenChart refuses a midpoint beside threshold breaks; map.setColorScale refuses one there.
  const midpoint =
    model.method !== 'custom' && rows.type !== 'threshold' ? model.midpoint : undefined;
  return { ...kept, ...rows, range, ...domainMidOf(midpoint) };
}

function domainMidOf(midpoint: number | undefined): { domainMid?: number } {
  return midpoint === undefined ? {} : { domainMid: midpoint };
}

/**
 * `map` with `encoding.color.scale` written from `model`, keeping the palette and any scale
 * setting the model does not own. Breaks and ends are cut from the rows the map colors
 * (`colorMeasureValues`), never from rows with no region. Never mutates `map`. Assumes a numeric measure and a model `map.setColorScale` has already
 * checked.
 */
export function writeColorScale(map: GeoMapSpec, model: ColorScaleModel): GeoMapSpec {
  const color: ColorChannel | undefined = map.encoding.color;
  if (!color) return map;
  const scale = scaleFor(map, unmodeledSettings(color.scale), model);
  return withScale(map, color, scale);
}

function withScale(map: GeoMapSpec, color: ColorChannel, scale: ColorScale): GeoMapSpec {
  return { ...map, encoding: { ...map.encoding, color: { ...color, scale } } };
}

/** The most classes `map.setColorScale` accepts, so custom breaks carry over as at most nine. */
const MAX_CARRIED_CLASSES = 9;

/** Scale types OpenChart classes a map's colors with, each class taking one color of the range. */
const CLASSED_TYPES: readonly unknown[] = ['quantize', 'quantile', 'threshold'];

/**
 * `map` in the palette `scheme` (the theme's default when undefined) with its classing unchanged:
 * a classed scale's colors are drawn again from the new palette, one per class it had; a scale
 * OpenChart classes on its own (no type) keeps no range, so it keeps the engine's classes; an
 * authored range on a continuous scale gives way to the palette. Never mutates `map`.
 */
export function recolorColorScale(map: GeoMapSpec, scheme: string | undefined): GeoMapSpec {
  const color: ColorChannel | undefined = map.encoding.color;
  if (!color) return map;
  const { range, scheme: _scheme, ...rest } = color.scale ?? {};
  const named = scheme === undefined ? {} : { scheme };
  const classes = CLASSED_TYPES.includes(rest.type) ? range?.length : undefined;
  const recolored = classes ? { range: classColors(paletteStops(map, scheme), classes) } : {};
  return withScale(map, color, { ...rest, ...named, ...recolored });
}

/**
 * The scale `after` (a map just switched to a new numeric measure, its channel freshly made)
 * takes from `before`: the same kind and palette, without what belongs to the old column's values.
 * Continuous stays continuous; equal ranges are cut again from the new values; equal counts keep
 * their count; custom breaks become equal counts with as many steps; a midpoint is cleared. A map
 * that was colored by text starts continuous, like a new choropleth. `after` comes back as is when
 * its measure is not numeric.
 */
export function carryColorScale(before: GeoMapSpec, after: GeoMapSpec): GeoMapSpec {
  const color: ColorChannel | undefined = after.encoding.color;
  if (color?.type !== 'quantitative') return after;
  const previous = readColorScale(before);
  const kept = previous ? unmodeledSettings(before.encoding.color?.scale) : {};
  const carried = withScale(after, color, kept);
  if (previous === undefined || previous.mode === 'continuous')
    return writeColorScale(carried, { mode: 'continuous' });
  if (previous.method === 'custom')
    return writeColorScale(carried, {
      mode: 'stepped',
      method: 'quantile',
      classes: Math.min(previous.breaks.length + 1, MAX_CARRIED_CLASSES),
    });
  return writeColorScale(carried, {
    mode: 'stepped',
    method: previous.method,
    classes: previous.classes,
  });
}
