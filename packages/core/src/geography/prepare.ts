/**
 * Writes the `Region id` column onto a map's prepared rows, and says which specs carry it. Pure.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { mapOf, type SupportedSpec } from '../spec-kind';
import { featureIndex } from './feature-index';
import { matchRegions } from './match';
import { type GeographyMatch, REGION_KEY_FIELD } from './types';

/**
 * True when `spec` is a map joined to its regions on `Region id`. Only such a map gets the column
 * written, and every place that hides the column from authors and readers asks this same question.
 */
export function keyedOnRegions(spec: SupportedSpec): boolean {
  return mapOf(spec)?.encoding.key?.field === REGION_KEY_FIELD;
}

/**
 * `rows` with `REGION_KEY_FIELD` set on each to its matched feature id, or null when the place
 * matched nothing. Keys are matched afresh from `rows` every call, so they follow the rows through
 * any filter or sort. Never mutates `rows`.
 */
export function withRegionKeys(
  rows: DataRow[],
  match: GeographyMatch,
  geo: GeoMapSpec['geo'],
): DataRow[] {
  const { keys } = matchRegions(rows, match, featureIndex(geo));
  return rows.map((row, position) => ({ ...row, [REGION_KEY_FIELD]: keys[position] ?? null }));
}
