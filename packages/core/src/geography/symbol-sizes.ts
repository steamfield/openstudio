/**
 * How a symbol map sizes its symbols. OpenChart draws a symbol's radius on a square-root scale
 * from the size scale's domain to its range, and with no domain it spans the data's own minimum to
 * maximum, so twice the value does not draw twice the area. OpenStudio writes the domain itself:
 * 0 to the largest value among the rows that are drawn, so with the smallest radius at 0 a
 * symbol's area is proportional to its value. A column with negative values runs from its
 * smallest value to its largest (the smallest value draws at the smallest radius), since an area
 * cannot be negative. A map saved before this keeps its range and no domain, and draws as it did
 * until the author next changes its size settings. Pure.
 */
import type { DataRow, GeoMapPointsLayer } from '@opendata-ai/openchart-core';

/** The radius range of new sized symbols, in px: 0 so areas are proportional, and OpenChart's largest. */
export const DEFAULT_SYMBOL_RADIUS: readonly [number, number] = [0, 20];

/** How a map's symbol sizes read, for the caption beside the radius fields. */
export type SymbolSizing =
  /** Area proportional to value: domain from 0, smallest radius 0. */
  | 'proportional'
  /** Domain from 0 with a smallest radius above 0, so small values stay visible. */
  | 'floored'
  /** From the smallest value to the largest, for a column with negative values. */
  | 'signed'
  /** A map saved before OpenStudio wrote the domain: OpenChart spans the data's minimum to maximum. */
  | 'earlier';

/** The finite numbers of `field` across `rows`. */
function valuesOf(rows: readonly DataRow[], field: string): number[] {
  return rows.flatMap((row) => {
    const value = row[field];
    return typeof value === 'number' && Number.isFinite(value) ? [value] : [];
  });
}

/**
 * The size scale's domain for `field` over the rows that are drawn: 0 to the largest value, or
 * the smallest to the largest when a value is negative. With no positive value the domain is 0 to
 * 1, so every symbol draws at the smallest radius rather than at OpenChart's fallback size.
 */
export function sizeDomain(rows: readonly DataRow[], field: string): [number, number] {
  const values = valuesOf(rows, field);
  const smallest = Math.min(...values);
  const largest = Math.max(...values);
  if (values.length && smallest < 0) return [smallest, largest];
  return [0, largest > 0 ? largest : 1];
}

/**
 * `points` with its size domain worked out again over its own rows, when OpenStudio wrote one;
 * unchanged when the symbols are one size or the map is older and has none.
 */
export function withSizeDomain(points: GeoMapPointsLayer): GeoMapPointsLayer {
  const size = points.size;
  if (!size?.field || !size.scale?.domain) return points;
  const domain = sizeDomain(points.data, size.field);
  const [low, high] = size.scale.domain as unknown[];
  if (low === domain[0] && high === domain[1]) return points;
  return { ...points, size: { ...size, scale: { ...size.scale, domain } } };
}

/**
 * `points` sized by `field` with a domain OpenStudio keeps, and `range` (else the range it has,
 * else {@link DEFAULT_SYMBOL_RADIUS}).
 */
export function sizedPoints(
  points: GeoMapPointsLayer,
  field: string,
  range?: readonly [number, number],
): GeoMapPointsLayer {
  const scale = points.size?.scale;
  const kept = (scale?.range as [number, number] | undefined) ?? [...DEFAULT_SYMBOL_RADIUS];
  return withSizeDomain({
    ...points,
    size: {
      ...(points.size?.field === field && points.size.format && { format: points.size.format }),
      field,
      type: 'quantitative',
      scale: { ...scale, domain: [0, 1], range: range ? [range[0], range[1]] : kept },
    },
  });
}

/** How `points` sizes its symbols, or undefined when they are one size. */
export function symbolSizing(points: GeoMapPointsLayer | undefined): SymbolSizing | undefined {
  const scale = points?.size?.scale;
  if (!points?.size) return undefined;
  const domain = scale?.domain as unknown[] | undefined;
  if (!domain || typeof domain[0] !== 'number') return 'earlier';
  if (domain[0] < 0) return 'signed';
  const range = scale?.range as unknown[] | undefined;
  return range?.[0] === 0 ? 'proportional' : 'floored';
}
