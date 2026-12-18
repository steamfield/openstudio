/** Thin dense lines at the source so neither the worksheet nor the model needs the raw rows. */
import { OperationInputError } from '../operations/types';
import type { JsonSchema } from './json-schema';

const field = { type: 'string', minLength: 1, maxLength: 120 } as const;

/** Shared sampling options for the preview and the reviewed query. */
export const LINE_SAMPLE_SCHEMA: JsonSchema = {
  type: 'object',
  description:
    'Optional for dense line charts only. Supply output column names for a unique date or numeric x, numeric y and optional series. Returns just these fields, up to 500 points per series including interval endpoints and extrema. Omit for exact values, gaps, totals or rankings.',
  properties: { x: field, y: field, series: field },
  required: ['x', 'y'],
  additionalProperties: false,
};

function identifier(name: unknown): string {
  if (typeof name !== 'string' || !name.trim() || name.length > 120 || name.includes('\0'))
    throw invalid();
  return `"${name.replaceAll('"', '""')}"`;
}

function invalid() {
  return new OperationInputError(
    '“downsample” needs distinct output column names for x, y and optionally series.',
  );
}

/**
 * M4-style sampling in equal-count buckets. Each bucket contributes up to four whole
 * observations. Ranking by position breaks ties even in a flat series. Use functions
 * supported by OpenData's SQL validator. Keep placeholders in their original order.
 * @throws {OperationInputError} When the field names do not identify distinct columns.
 */
export function sampleLineQuery(sql: string, options: unknown): string {
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    Object.keys(options).some((k) => !['x', 'y', 'series'].includes(k))
  )
    throw invalid();
  const fields = options as Record<string, unknown>;
  const x = identifier(fields.x);
  const y = identifier(fields.y);
  const series = fields.series === undefined ? undefined : identifier(fields.series);
  const names = series ? [x, y, series] : [x, y];
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) throw invalid();
  const group = series ? `PARTITION BY ${series}` : '';
  const bucket = series ? 'line_id, bin_id' : 'bin_id';
  return `WITH ordered_points AS (
  SELECT ${x} AS px, ${y} AS py,${series ? ` ${series} AS line_id,` : ''}
    row_number() OVER (${group ? `${group} ` : ''}ORDER BY ${x}, ${y}) AS pos,
    count(*) OVER (${group}) AS n
  FROM (
${sql.replace(/;$/, '')}
  ) AS observations
), buckets AS (
  SELECT *, floor((pos - 1) * 125 / n) AS bin_id FROM ordered_points
), ranked_points AS (
  SELECT *,
    min(pos) OVER (PARTITION BY ${bucket}) AS first_pos,
    max(pos) OVER (PARTITION BY ${bucket}) AS last_pos,
    row_number() OVER (PARTITION BY ${bucket} ORDER BY py, pos) AS low_rank,
    row_number() OVER (PARTITION BY ${bucket} ORDER BY py DESC, pos) AS high_rank
  FROM buckets
)
SELECT px AS ${x}, py AS ${y}${series ? `, line_id AS ${series}` : ''}
FROM ranked_points
WHERE n <= 500 OR pos IN (first_pos, last_pos) OR low_rank = 1 OR high_rank = 1
ORDER BY ${series ? 'line_id, ' : ''}pos`;
}
