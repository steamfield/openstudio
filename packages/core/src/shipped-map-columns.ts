/**
 * The columns a map reads from its rows, and the `Region id` keys a matched map ships beside them.
 * `shipped-data.ts` reads these for the map kind.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { channelColumns, tooltipColumns } from './channel-columns';
import { keyedOnRegions, pointsShareMapRows } from './geography/predicates';
import { REGION_KEY_FIELD } from './geography/types';
import { mapOf, type SupportedSpec } from './spec-kind';

/**
 * The columns a symbol map's points read from the map's own rows: where they stand, their size,
 * color, shape, labels, tooltip and the key that names each point. A layer with rows of its own reads none of the map's; points on
 * regions stand on `Region id`, which prepare writes.
 */
function sharedPointColumns(spec: SupportedSpec, drawnOnly: boolean): string[] {
  const points = mapOf(spec)?.points;
  if (!points || !pointsShareMapRows(spec)) return [];
  const { longitude, latitude, size, color, shape, text, tooltip, key } = points;
  return [
    ...[longitude, latitude, size, color, shape, text, drawnOnly ? undefined : key].flatMap(
      (channel) => channelColumns(channel, drawnOnly),
    ),
    ...tooltipColumns(tooltip, drawnOnly),
  ];
}

/**
 * The columns `map` reads from its rows: its join key (unless `drawnOnly`), color, labels, time
 * and tooltip, and a symbol map's point channels.
 */
export function mapColumns(map: GeoMapSpec, drawnOnly: boolean): string[] {
  // Map joins use the chart's rows, and so do a symbol map's points.
  const { key, color, text, textPriority, time, tooltip } = map.encoding;
  return [
    ...[drawnOnly ? undefined : key, color, text, textPriority, time].flatMap((channel) =>
      channelColumns(channel, drawnOnly),
    ),
    ...tooltipColumns(tooltip, drawnOnly),
    ...sharedPointColumns(map, drawnOnly),
  ];
}

/**
 * Each prepared row's `Region id`, in row order, for a map keyed on it; undefined for anything
 * else. The keys come from `spec.data`, the same filtered rows that ship.
 */
export function regionKeysOf(spec: SupportedSpec): (string | null)[] | undefined {
  if (!keyedOnRegions(spec)) return undefined;
  return spec.data.map((row) => {
    const key = row[REGION_KEY_FIELD];
    return typeof key === 'string' ? key : null;
  });
}
