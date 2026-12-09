/**
 * The color scale model Refine edits for a map (continuous or stepped, the step method, class
 * count, custom breaks and a diverging midpoint), read from and written to the spec's
 * `encoding.color.scale`. Pure.
 *
 * A stepped scale keeps its class count as the length of `scale.range`, one color per class drawn
 * from the palette, with `scheme` kept beside it so the palette still names itself. OpenChart uses
 * an explicit range over the scheme, so a palette change must write the range again.
 */
import { type GeoMapSpec, resolveSchemeName, resolveTheme } from '@opendata-ai/openchart-core';

/**
 * How a map's numeric measure maps to color. Continuous is a linear gradient; stepped equal uses
 * OpenChart's `quantize`, quantile its `quantile`, and custom its `threshold` with `breaks` as
 * the domain. `midpoint` sets the diverging palette's center (`domainMid`).
 */
export type ColorScaleModel =
  | { mode: 'continuous'; midpoint?: number }
  | { mode: 'stepped'; method: 'equal' | 'quantile'; classes: number; midpoint?: number }
  | { mode: 'stepped'; method: 'custom'; breaks: number[] };

type ColorChannel = NonNullable<GeoMapSpec['encoding']['color']>;
type ColorScale = NonNullable<ColorChannel['scale']>;

/** OpenChart's class count for a stepped scale that names no colors of its own. */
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
 * It reads what OpenChart draws: a scale with no type, or a type the engine ignores on a map, is
 * classed in equal ranges, like `quantize`.
 */
export function readColorScale(map: GeoMapSpec): ColorScaleModel | undefined {
  const color = map.encoding.color;
  if (color?.type !== 'quantitative') return undefined;
  const scale: ColorScale = color.scale ?? {};
  if (CONTINUOUS_TYPES.includes(scale.type)) return { mode: 'continuous', ...midpointOf(scale) };
  if (scale.type === 'threshold')
    return { mode: 'stepped', method: 'custom', breaks: numbersOf(scale.domain) };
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
  const stops = () => paletteStops(map, kept.scheme);
  if (model.mode === 'continuous')
    return { ...kept, type: 'linear', ...domainMidOf(model.midpoint) };
  if (model.method === 'custom')
    return {
      ...kept,
      type: 'threshold',
      domain: model.breaks,
      range: classColors(stops(), model.breaks.length + 1),
    };
  return {
    ...kept,
    type: model.method === 'equal' ? 'quantize' : 'quantile',
    range: classColors(stops(), model.classes),
    ...domainMidOf(model.midpoint),
  };
}

function domainMidOf(midpoint: number | undefined): { domainMid?: number } {
  return midpoint === undefined ? {} : { domainMid: midpoint };
}

/**
 * `map` with `encoding.color.scale` written from `model`, keeping the palette and any scale
 * setting the model does not own. Never mutates `map`. Assumes a numeric measure and a model
 * `map.setColorScale` has already checked.
 */
export function writeColorScale(map: GeoMapSpec, model: ColorScaleModel): GeoMapSpec {
  const color: ColorChannel | undefined = map.encoding.color;
  if (!color) return map;
  const scale = scaleFor(map, unmodeledSettings(color.scale), model);
  return { ...map, encoding: { ...map.encoding, color: { ...color, scale } } };
}
