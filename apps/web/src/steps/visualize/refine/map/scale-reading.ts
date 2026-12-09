/**
 * What the Color section reads off a choropleth's measure (the values the map colors, core's
 * `colorMeasureValues`): the histogram's bins, the class breaks OpenChart draws, how many places
 * fall in each class, the rows off the map a quantile scale is still cut from, the median, and the
 * breaks a switch to Custom starts from. Pure apart from asking OpenChart for the breaks, which it
 * compiles over the one-triangle placeholder so no boundaries are drawn.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import type { ColorScaleModel } from '@openstudio/core/geography/color-scale';
import { tidyNumber } from '@openstudio/core/geography/equal-ranges';
import { UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';

/** How many equal-width bars the histogram cuts the values into. */
const BIN_COUNT = 16;
/** A size wide enough that OpenChart lays out every class of the legend. */
const PROBE_SIZE = { width: 1280, height: 800 };

/** One bar of the histogram: the values from `lower` up to `upper`, and how many there are. */
export interface HistogramBin {
  lower: number;
  upper: number;
  count: number;
}

/** The values cut into equal-width bars from the lowest to the highest; one bar when they agree. */
export function histogramBins(values: readonly number[]): HistogramBin[] {
  if (values.length === 0) return [];
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  if (lowest === highest) return [{ lower: lowest, upper: highest, count: values.length }];
  const width = (highest - lowest) / BIN_COUNT;
  const counts = new Array<number>(BIN_COUNT).fill(0);
  for (const value of values)
    counts[Math.min(BIN_COUNT - 1, Math.floor((value - lowest) / width))] += 1;
  return counts.map((count, index) => ({
    lower: lowest + index * width,
    upper: index === BIN_COUNT - 1 ? highest : lowest + (index + 1) * width,
    count,
  }));
}

/**
 * How many rows the map does not color still hold a value its steps are cut from: OpenChart cuts a
 * `quantile` scale (equal counts split at a midpoint, or an older map's equal counts) over every
 * row of `map.data`, so an unmatched or left-off total row moves its breaks. `values` are the
 * colored rows' values. Zero for any other scale, whose breaks are cut from `values` alone.
 */
export function offMapRowsCut(map: GeoMapSpec, values: readonly number[]): number {
  const { color } = map.encoding;
  if (color?.scale?.type !== 'quantile' || !Array.isArray(map.data)) return 0;
  const cut = map.data.filter((row) => {
    const value = row[color.field];
    return typeof value === 'number' && Number.isFinite(value);
  }).length;
  return Math.max(0, cut - values.length);
}

/**
 * The breaks OpenChart draws `map`'s stepped color scale with; `[]` for a continuous scale.
 * Threshold breaks (equal ranges, equal counts core cut, custom steps) are the scale's own. A
 * `quantile` scale (equal counts over every row, or split at a midpoint) and the rounded equal
 * ranges of an older map's `quantize` scale are read off the legend OpenChart lays out for the
 * same channel and rows over the placeholder boundaries, so they are the breaks the map draws:
 * quantize may draw fewer classes than asked for, and ties repeat a quantile break.
 * @throws {Error} Whatever OpenChart throws for a channel it cannot compile.
 */
export function drawnBreaks(map: GeoMapSpec, model: ColorScaleModel): number[] {
  if (model.mode === 'continuous') return [];
  if (model.method === 'custom') return model.breaks;
  const { color, key } = map.encoding;
  const scale = color?.scale;
  if (scale?.type === 'threshold' && Array.isArray(scale.domain))
    return scale.domain.filter((value): value is number => typeof value === 'number');
  if (!color || !key) return [];
  const probe: GeoMapSpec = {
    type: 'map',
    data: map.data,
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY), objectKey: 'unattached' },
    encoding: { key, color },
    legend: { show: true },
    ...(map.theme === undefined ? {} : { theme: map.theme }),
  };
  const layout = compileGeoMap(structuredClone(probe), { ...PROBE_SIZE, onWarn: () => {} });
  const legend = layout.continuousLegend;
  if (legend?.mode !== 'binned') return [];
  const ticks = legend.ticks.map(({ value }) => tidyNumber(value));
  // The legend also labels a midpoint that is not a break; the bins say how many breaks there are.
  const midpoint = color?.scale?.domainMid;
  const extra = ticks.length - (legend.bins.length - 1);
  if (extra > 0 && typeof midpoint === 'number')
    ticks.splice(ticks.indexOf(tidyNumber(midpoint)), 1);
  return ticks;
}

/** How many values fall in each class `breaks` cut, a value on a break counting above it. */
export function classCounts(values: readonly number[], breaks: readonly number[]): number[] {
  const counts = new Array<number>(breaks.length + 1).fill(0);
  for (const value of values) counts[breaks.filter((cut) => value >= cut).length] += 1;
  return counts;
}

/** The middle value, or the mean of the two middle ones; undefined for no values. */
export function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1
      ? sorted[middle]
      : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
  return value === undefined ? undefined : tidyNumber(value);
}

/** The round step (1, 2 or 5 times a power of ten) nearest above `rough`. */
function roundStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const multiple = [1, 2, 5, 10].find((candidate) => candidate * power >= rough) ?? 10;
  return multiple * power;
}

/**
 * `count - 1` ascending breaks at round numbers (a 1, 2 or 5 step) from just above the lowest
 * value, for custom steps that do not start from the breaks already drawn. Round numbers are what
 * an author types, and they keep a new custom scale from landing on the equal ranges exactly,
 * which would read back as equal ranges.
 */
export function roundBreaks(values: readonly number[], count: number): number[] {
  const lowest = values.length ? Math.min(...values) : 0;
  const highest = values.length ? Math.max(...values) : count;
  const span = highest > lowest ? highest - lowest : count;
  const step = roundStep(span / count);
  const first = Math.floor(lowest / step) * step + step;
  return Array.from({ length: count - 1 }, (_, index) => tidyNumber(first + index * step));
}
