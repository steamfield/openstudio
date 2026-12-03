/** Browser-only suggestions from the chosen dataset's metadata; never calls a model. */
import type { DatasetSummary } from '../opendata/client';

const NUMBER_TYPES = new Set(['integer', 'int', 'bigint', 'float', 'double', 'decimal', 'number']);
const TEXT_TYPES = new Set(['string', 'text', 'varchar']);

/** Returns up to three requests using the column names OpenData supplied. */
export function exampleRequests(summary: DatasetSummary): string[] {
  const columns = summary.columns.filter((column) => column.name.trim());
  const numeric = columns.filter((column) => NUMBER_TYPES.has(column.type.toLowerCase()));
  const measure =
    numeric.find((column) => !/^(year|month|quarter)$/i.test(column.name)) ?? numeric[0];
  if (!measure) return [];
  const text = columns.filter((column) => TEXT_TYPES.has(column.type.toLowerCase()));
  const group =
    text.find((column) => column.name.toLowerCase() === summary.geographicScope?.toLowerCase())
      ?.name ??
    text[0]?.name ??
    summary.geographicScope;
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
