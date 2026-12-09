/**
 * Names for symbols no column labels. OpenChart names each symbol, and titles its tooltip, by the
 * points layer's `key`; with none it falls back to the row's position ("0", "1"), which reads as
 * nothing. A symbol map drawn anywhere (the mount, image export, the server's picture) names such
 * symbols "Symbol 1 of 3" instead. The names exist only while drawing: they are never saved,
 * shipped as data or shown as a column. Pure.
 */
import type { GeoMapPointsLayer } from '@opendata-ai/openchart-core';
import { mapOf, type SupportedSpec } from '../spec-kind';

/** The field the drawn names are written under. */
export const SYMBOL_NAME_FIELD = 'Symbol';

/** `points` keyed on "Symbol N of M" when no column labels them; else `points` as they are. */
export function namedSymbols(points: GeoMapPointsLayer): GeoMapPointsLayer {
  if (points.key) return points;
  // A column of that name is the author's; its values are never overwritten.
  if (points.data.some((row) => Object.hasOwn(row, SYMBOL_NAME_FIELD))) return points;
  const total = points.data.length;
  return {
    ...points,
    key: { field: SYMBOL_NAME_FIELD, type: 'nominal' },
    data: points.data.map((row, position) => ({
      ...row,
      [SYMBOL_NAME_FIELD]: `Symbol ${position + 1} of ${total}`,
    })),
  };
}

/** `spec` with its symbols named as {@link namedSymbols} names them; any other spec as it is. */
export function withNamedSymbols<T extends SupportedSpec>(spec: T): T {
  const map = mapOf(spec);
  if (!map?.points) return spec;
  return { ...spec, points: namedSymbols(map.points) };
}
