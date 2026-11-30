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
 * Checks that a categorical mark represents its observations without aggregation.
 * @throws {CompositionError} When Lollipop has incompatible axes or observations repeat a category and series.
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
  const color = encoding.color;
  const series =
    kind !== 'arc' &&
    color &&
    'field' in color &&
    (color.type === 'nominal' ||
      color.type === 'ordinal' ||
      (kind === 'point' && color.type === 'temporal'))
      ? color.field
      : undefined;
  const facet = encoding.facet ?? encoding.row ?? encoding.column;
  const categoryField = observationCategory(kind, encoding);
  if (categoryField) {
    const identities = observations.map((row) =>
      JSON.stringify([
        row[categoryField],
        facet ? row[facet.field] : null,
        kind === 'range' ? null : series ? row[series] : null,
      ]),
    );
    if (new Set(identities).size !== identities.length)
      throw new CompositionError(
        'Several observations share a category and series. Use Data to filter or summarize, or choose Table to show every row.',
      );
  }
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
