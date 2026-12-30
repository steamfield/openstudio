/** Browser-only suggestions from the chosen dataset's metadata; never calls a model. */
import { timeField } from '@openstudio/core/opendata/source-coverage';
import type { DatasetSummary } from '../opendata/client';

/** Numeric types in OpenData and the prepared chart. */
const NUMBER_TYPES = new Set([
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
/** Identifiers and time components are not measures. */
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

/** Makes a database identifier readable without changing the field it refers to. */
export function fieldLabel(name: string, label?: string) {
  if (typeof label === 'string' && label.trim()) return label;
  if (!/[_-]/.test(name)) return name;
  const words = name.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Returns up to three requests using the column names OpenData supplied. */
export function exampleRequests(summary: DatasetSummary): string[] {
  const columns = summary.columns
    .filter((column) => column.name.trim())
    .map((column) => ({ ...column, type: column.type.toLowerCase().replace(/\(.*$/, '').trim() }));
  const measure = columns.find(
    (column) =>
      NUMBER_TYPES.has(column.type) &&
      !NON_MEASURE_NAME.test(column.name) &&
      !timeField(column.name),
  );
  if (!measure) return [];
  const text = columns.filter((column) => TEXT_TYPES.has(column.type) && !timeField(column.name));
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
  const label = fieldLabel(measure.name);
  const examples: string[] = [];
  if (multiple) examples.push(`${label} each ${unit} from ${first} to ${last}`);
  if (group)
    examples.push(
      `${label} by ${fieldLabel(group)}${last !== undefined && Number.isFinite(last) ? ` in ${last}` : ''}`,
    );
  if (multiple && group)
    examples.push(`Change in ${label} from ${first} to ${last} for each ${fieldLabel(group)}`);
  return examples.filter((example) => example.length <= 95);
}
