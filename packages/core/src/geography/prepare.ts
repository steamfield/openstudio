/** Writes the `Region id` column onto a map's prepared rows. Pure. */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import type { GeographyMatch } from './types';

/**
 * `rows` with `REGION_KEY_FIELD` set on each to its matched feature id, or null when the place
 * matched nothing. Never mutates `rows`.
 */
export function withRegionKeys(
  _rows: DataRow[],
  _match: GeographyMatch,
  _geo: GeoMapSpec['geo'],
): DataRow[] {
  throw new Error('not implemented');
}
