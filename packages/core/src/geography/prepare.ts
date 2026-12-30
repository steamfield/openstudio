/**
 * Writes the `Region id` column onto a map's prepared rows. Pure.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { featureIndex } from './feature-index';
import { matchRegions } from './match';
import { regionsLeftOutOnPurpose } from './projection-gaps';
import { type GeographyMatch, type GeographyRef, REGION_KEY_FIELD } from './types';

/**
 * `rows` with `REGION_KEY_FIELD` set on each to its matched feature id, or null when the place
 * matched nothing or lies outside the projection. Keys are matched afresh from `rows` every
 * call, so they follow the rows through any filter or sort. Never mutates `rows`.
 */
export function withRegionKeys(
  rows: DataRow[],
  match: GeographyMatch,
  geo: GeoMapSpec['geo'],
  geography?: GeographyRef,
): DataRow[] {
  const { keys } = matchRegions(rows, match, featureIndex(geo));
  const excluded = regionsLeftOutOnPurpose(geography, geo);
  return rows.map((row, position) => {
    const key = keys[position];
    return { ...row, [REGION_KEY_FIELD]: key && !excluded.has(key) ? key : null };
  });
}
