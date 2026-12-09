/**
 * The columns a map reads from its rows, the place columns and rows a matched map publishes, and
 * the `Region id` keys it ships beside them. `shipped-data.ts` reads these for the map kind.
 */

import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { channelColumns, tooltipColumns } from './channel-columns';
import { placeLabel } from './geography/match';
import {
  keyedOnRegions,
  pointKeyOnlyLabels,
  pointsShareMapRows,
  regionKeyMatch,
} from './geography/predicates';
import { type GeographyRef, REGION_KEY_FIELD } from './geography/types';
import type { SupportedSpec } from './spec-kind';

/** What the published-map functions read from a project. */
interface MapProject {
  spec: SupportedSpec;
  geography?: GeographyRef;
}

/**
 * The columns a symbol map's points read from the map's own rows: where they stand, their size,
 * color, shape, labels and tooltip, and a key that callouts, insets, labels or time look points up
 * by. A key that only names points for their accessible labels is not read: the embed drops it
 * when its column does not ship, and prepare drops it when the column goes. A layer with rows of
 * its own reads none of the map's; points on regions stand on `Region id`, which prepare writes.
 */
function sharedPointColumns(map: GeoMapSpec, drawnOnly: boolean): string[] {
  const { points } = map;
  if (!points || !pointsShareMapRows(map)) return [];
  const { longitude, latitude, size, color, shape, text, tooltip } = points;
  const key = drawnOnly || pointKeyOnlyLabels(map) ? undefined : points.key;
  return [
    ...[longitude, latitude, size, color, shape, text, key].flatMap((channel) =>
      channelColumns(channel, drawnOnly),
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
 * The place columns a map keyed on regions matches its rows on. The map reads them, and they ship
 * so a reader can tell which place each value belongs to; empty for any other spec.
 */
export function placeColumnsOf(project: MapProject): string[] {
  return regionKeyMatch(project)?.columns ?? [];
}

/**
 * The prepared rows that publish: on a map keyed on regions, every row but those whose place the
 * author left off the map (`match.ignore`), which are not on the map. A row whose place is only
 * unmatched is drawn as no data and the author has not decided, so it ships. Every row otherwise.
 */
export function publishedRows(project: MapProject): DataRow[] {
  const match = regionKeyMatch(project);
  const ignored = new Set(match?.ignore ?? []);
  if (!match || ignored.size === 0) return project.spec.data;
  return project.spec.data.filter((row) => !ignored.has(placeLabel(row, match.columns)));
}

/**
 * Each of `rows`' `Region id`, in row order, for a map keyed on it; undefined for anything else.
 * `rows` are the rows that ship, so the keys stay parallel to them.
 */
export function regionKeysOf(spec: SupportedSpec, rows: DataRow[]): (string | null)[] | undefined {
  if (!keyedOnRegions(spec)) return undefined;
  return rows.map((row) => {
    const key = row[REGION_KEY_FIELD];
    return typeof key === 'string' ? key : null;
  });
}
