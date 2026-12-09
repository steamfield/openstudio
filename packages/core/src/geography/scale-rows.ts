/**
 * The parts of a map's color scale that depend on the rows it colors: its type and its `domain`
 * (a continuous scale's ends, or a stepped scale's breaks). Pure. Wherever a row whose place
 * matched no region or was left off the map holds a value, core works these out from
 * `colorMeasureValues` and writes them, so the saved scale is cut from the map's own regions.
 * OpenChart 9.14 scaled on every row of `map.data`, which made this necessary; since 9.15 it
 * scales only rows that join a region (tryopendata/openchart#206), so the written settings restate
 * what it would draw on its own.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { ColorScaleModel } from './color-scale';
import { colorMeasureValues, hasUncoloredValues } from './colored-rows';
import { equalCountBreaks, equalRangeBreaks } from './equal-ranges';

/** The row-dependent settings of a color scale; `type` is left out where the model keeps any. */
export interface RowScaleSettings {
  type?: 'threshold' | 'quantize' | 'quantile';
  domain?: number[];
}

/** The lowest and highest of `values`, widened to take in `midpoint`, as OpenChart's own ends do. */
function endsOf(values: readonly number[], midpoint: number | undefined): number[] {
  const ends = midpoint === undefined ? values : [...values, midpoint];
  return [Math.min(...ends), Math.max(...ends)];
}

/**
 * `map`'s row-dependent scale settings for `model`. Continuous keeps its type (linear, log and the
 * rest all read as continuous) and gets explicit ends only while a row it does not color has a
 * value. Equal ranges are always threshold breaks (`quantize` when the values have no spread).
 * Equal counts are OpenChart's `quantile`, or threshold breaks cut from the colored values while a
 * row it does not color has a value; with a midpoint they stay `quantile`, which OpenChart splits
 * around the midpoint itself. Custom breaks are the model's own.
 */
export function rowScaleSettings(map: GeoMapSpec, model: ColorScaleModel): RowScaleSettings {
  const values = colorMeasureValues(map);
  const uncolored = hasUncoloredValues(map) && values.length > 0;
  if (model.mode === 'continuous')
    return uncolored ? { domain: endsOf(values, model.midpoint) } : {};
  if (model.method === 'custom') return { type: 'threshold', domain: model.breaks };
  if (model.method === 'equal') {
    const breaks = equalRangeBreaks(values, model.classes);
    return breaks.length ? { type: 'threshold', domain: breaks } : { type: 'quantize' };
  }
  if (!uncolored || model.midpoint !== undefined) return { type: 'quantile' };
  const breaks = equalCountBreaks(values, model.classes);
  return breaks.length ? { type: 'threshold', domain: breaks } : { type: 'quantile' };
}

/**
 * The row-dependent settings of a scale OpenChart classes in rounded equal ranges itself (a
 * `quantize` scale, or one with no type, as maps made before equal ranges were cut by core
 * have): explicit ends while a row the map does not color holds a value, so OpenChart rounds its
 * breaks over the colored values alone. The scale keeps its own type.
 */
export function roundedRangeSettings(map: GeoMapSpec, midpoint?: number): RowScaleSettings {
  const values = colorMeasureValues(map);
  return hasUncoloredValues(map) && values.length > 0 ? { domain: endsOf(values, midpoint) } : {};
}
