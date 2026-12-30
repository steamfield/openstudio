/** Chart composition, its data fields, and the rules each mark requires. */
import type { DataRow, Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { runTransforms } from '@opendata-ai/openchart-engine';
import { fieldType } from './document';
import type { SupportedSpec } from './spec-kind';

/** Fields other than row identity fields, in the order they appear in the data. */
export function visibleFields(spec: SupportedSpec): string[] {
  return [...new Set(spec.data.flatMap(Object.keys))].filter(
    (field) => spec.fields?.[field]?.role !== 'identity',
  );
}
/** Axis choices describe the plotted observations; source-table views stay raw. */
export function encodingRows(spec: SupportedSpec): DataRow[] {
  return !('type' in spec) && spec.transform?.length
    ? runTransforms(spec.data, spec.transform)
    : spec.data;
}

/** Available fields after the chart's transforms. */
export function encodingFields(spec: SupportedSpec): string[] {
  return visibleFields({ ...spec, data: encodingRows(spec) });
}

/** Encodes a field, retaining its settings when the channel already uses it. */
export function fieldChannel(
  spec: SupportedSpec,
  field: string,
  previous?: EncodingChannel,
): EncodingChannel {
  const type = fieldType(encodingRows(spec), field, spec.fields);
  const encodingType =
    type === 'number' ? 'quantitative' : type === 'date' ? 'temporal' : 'nominal';
  // Keep intentional formats and titles when the field is unchanged; a different
  // field has different meaning and gets neutral defaults until the author tunes it.
  return previous?.field === field ? previous : { field, type: encodingType };
}

/** A composition cannot use the selected fields or observations. */
export class CompositionError extends Error {
  override name = 'CompositionError';
}

/**
 * Repeated categories that a summary or table can represent.
 * @throws Never.
 */
export class RepeatedObservationsError extends CompositionError {
  override name = 'RepeatedObservationsError';

  constructor(
    readonly count: number,
    readonly groupby: readonly string[],
    readonly field: string,
    readonly blankRows = 0,
  ) {
    super(`${repeatCount(count)}. Sum them, average them, or show a table.`);
  }

  /** The sentence for a surface that offers no Sum, Average or Show a table buttons. */
  get messageWithoutFixes(): string {
    return `${repeatCount(this.count)}. Choose fields that tell them apart, or set a Summary on the Data step.`;
  }
}

function repeatCount(count: number): string {
  return count === 1 ? '1 category repeats' : `${count} categories repeat`;
}

/**
 * Checks that a categorical mark represents its observations without aggregation.
 * @throws {CompositionError} When Lollipop has incompatible axes.
 * @throws {RepeatedObservationsError} When observations repeat a category and series.
 */
export function assertCompositionObservations(
  kind: string,
  encoding: Encoding,
  observations: DataRow[],
): void {
  if (
    kind === 'lollipop' &&
    (encoding.x?.type !== 'quantitative' ||
      !['nominal', 'ordinal'].includes(encoding.y?.type ?? ''))
  )
    throw new CompositionError('Lollipops require a numeric X field and a category Y field.');
  const repeats = observationRepeats(kind, encoding, observations);
  if (repeats) throw repeats;
}

/**
 * Finds repeated categories in the chart's plotted rows, or undefined when none repeat.
 * @throws {Error} When OpenChart cannot run authored transforms.
 * @throws {TypeError} When a plotted value cannot be converted or serialized.
 */
export function repeatedObservations(spec: SupportedSpec): RepeatedObservationsError | undefined {
  if ('type' in spec) return undefined;
  const kind = typeof spec.mark === 'string' ? spec.mark : spec.mark.type;
  return observationRepeats(kind, spec.encoding, encodingRows(spec));
}

function observationSeries(kind: string, encoding: Encoding): string | undefined {
  const color = encoding.color;
  return kind !== 'arc' &&
    kind !== 'range' &&
    color &&
    'field' in color &&
    (color.type === 'nominal' ||
      color.type === 'ordinal' ||
      (kind === 'point' && color.type === 'temporal'))
    ? color.field
    : undefined;
}

function observationRepeats(
  kind: string,
  encoding: Encoding,
  observations: DataRow[],
): RepeatedObservationsError | undefined {
  const category = observationCategory(kind, encoding);
  if (!category) return undefined;
  const facet = encoding.facet ?? encoding.row ?? encoding.column;
  const series = observationSeries(kind, encoding);
  const groupby = [
    ...new Set([category, facet?.field, series].filter((field) => field !== undefined)),
  ];
  const field =
    kind === 'arc'
      ? encoding.theta?.field
      : encoding.x?.field === category
        ? encoding.y?.field
        : encoding.x?.field;
  if (!field) return undefined;
  const blank = (value: unknown) => value == null || value === '';
  const identities = new Set<string>();
  const repeatedCategories = new Set<string>();
  for (const row of observations) {
    // A new row draws nothing until it has a category or a value.
    if (blank(row[category]) && blank(row[field])) continue;
    const categoryKey = [row[category], facet ? row[facet.field] : null];
    const identity = JSON.stringify([...categoryKey, series ? row[series] : null]);
    if (identities.has(identity)) repeatedCategories.add(JSON.stringify(categoryKey));
    identities.add(identity);
  }
  if (!repeatedCategories.size) return undefined;
  const blanks = observations.filter((row) => blank(row[category])).length;
  return new RepeatedObservationsError(repeatedCategories.size, groupby, field, blanks);
}

function observationCategory(kind: string, encoding: Encoding): string | undefined {
  if (kind === 'arc')
    return encoding.color && 'field' in encoding.color ? encoding.color.field : undefined;
  if (kind === 'point')
    return [encoding.x, encoding.y].find((axis) =>
      ['nominal', 'ordinal'].includes(axis?.type ?? ''),
    )?.field;
  if (kind === 'bar' || kind === 'range')
    return encoding.x?.type === 'quantitative' ? encoding.y?.field : encoding.x?.field;
  if (kind === 'line' || kind === 'area') return encoding.x?.field;
  if (kind === 'lollipop') return encoding.y?.field;
  return undefined;
}
