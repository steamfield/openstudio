/** Browser-only suggestions from the chosen dataset's metadata; never calls a model. */
import type { DatasetSummary } from '../opendata/client';

export const NUMBER_TYPES = new Set([
  'integer',
  'int',
  'bigint',
  'float',
  'double',
  'decimal',
  'number',
  'smallint',
  'tinyint',
  'hugeint',
  'ubigint',
  'uinteger',
  'real',
  'float4',
  'float8',
  'numeric',
]);
export const NON_MEASURE_NAME =
  /(^|_)(year|month|quarter|day|date|id|code|number|num|fips|zip|key)(_|$)/i;
const COMPARABLE_UNITS = new Set([
  'state',
  'county',
  'city',
  'metro',
  'district',
  'campus',
  'school',
  'tract',
  'zip',
  'region',
]);
const TEXT_TYPES = new Set(['string', 'text', 'varchar']);

/** Returns up to three requests using the column names OpenData supplied. */
export function exampleRequests(summary: DatasetSummary): string[] {
  const columns = summary.columns
    .filter((column) => column.name.trim())
    .map((column) => ({ ...column, type: column.type.toLowerCase().replace(/\(.*$/, '').trim() }));
  const measure = columns.find(
    (column) => NUMBER_TYPES.has(column.type) && !NON_MEASURE_NAME.test(column.name),
  );
  if (!measure) return [];
  const text = columns.filter((column) => TEXT_TYPES.has(column.type));
  const scope = summary.geographicScope?.trim();
  const geography =
    scope && COMPARABLE_UNITS.has(scope.toLowerCase())
      ? scope
      : scope && /^multi[- ]country$/i.test(scope)
        ? 'country'
        : undefined;
  const group =
    text.find((column) => column.name.toLowerCase() === summary.geographicScope?.toLowerCase())
      ?.name ??
    text[0]?.name ??
    geography;
  const years = summary.period && summary.periodYears;
  const first = years?.[0];
  const last = years?.[1];
  const multiple =
    first !== undefined &&
    last !== undefined &&
    Number.isFinite(first) &&
    Number.isFinite(last) &&
    first < last;
  const grain = summary.temporalGranularity?.toLowerCase();
  const unit = grain === 'monthly' ? 'month' : grain === 'quarterly' ? 'quarter' : 'year';
  const examples: string[] = [];
  if (multiple) examples.push(`${measure.name} each ${unit} from ${first} to ${last}`);
  if (group)
    examples.push(
      `${measure.name} by ${group}${last !== undefined && Number.isFinite(last) ? ` in ${last}` : ''}`,
    );
  if (multiple && group)
    examples.push(`Change in ${measure.name} from ${first} to ${last} for each ${group}`);
  return examples.filter((example) => example.length <= 95);
}
