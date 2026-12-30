/** Shared annotation inputs and stable note identities. */
import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import type { ChartRef } from '../chart-ref';
import { deriveChartType, markOf } from '../chart-type';
import { chartTypeMetadata } from '../chart-types/metadata';
import type { StudioProject } from '../project';
import { chartOf } from '../spec-kind';
import { type FieldPath, readOneOf, readRef } from './define';
import { OperationInputError, OperationRefusedError } from './types';

/** Explains where to put text when the mark has no note anchors. */
export function noteRefusal(chart: ChartSpec): string | undefined {
  if (markOf(chart) !== 'arc') return;
  const name = chartTypeMetadata(deriveChartType(chart))?.name.toLowerCase() ?? 'pie';
  const article = /^[aeiou]/.test(name) ? 'An' : 'A';
  return `${article} ${name} has no axes for notes. Use Description instead.`;
}

/** Reads the fill pattern shared by range creation and updates. @throws OperationInputError for unknown patterns. */
export function readRangePattern(input: unknown, field: FieldPath) {
  return readOneOf(input, field, ['none', 'hatch']);
}

/** Validates numeric or temporal range endpoints. @throws OperationInputError When a date is invalid or the endpoints do not increase. */
export function checkRangeOrder(
  chart: ChartSpec,
  axis: 'x' | 'y',
  start: string | number,
  end: string | number,
): void {
  const type = chart.encoding[axis]?.type;
  if (type !== 'quantitative' && type !== 'temporal') return;
  const first = type === 'temporal' ? Date.parse(String(start)) : Number(start);
  const last = type === 'temporal' ? Date.parse(String(end)) : Number(end);
  if (type === 'temporal' && (!Number.isFinite(first) || !Number.isFinite(last)))
    throw new OperationInputError('Use a valid date for the note anchor.');
  if (first >= last) throw new OperationInputError('The range has to end after it starts.');
}
/** Reads an authored anchor. @throws OperationRefusedError When the anchor is blank or not numeric on a numeric axis. */
export function anchorOf(chart: ChartSpec, axis: 'x' | 'y', typed: string): string | number {
  if (!typed.trim()) throw new OperationRefusedError('Enter an anchor value.');
  if (chart.encoding[axis]?.type !== 'quantitative') return typed;
  const number = Number(typed);
  if (!Number.isFinite(number))
    throw new OperationRefusedError('Use a numeric anchor on a numeric axis.');
  return number;
}

/** Requires a chart project. @throws OperationRefusedError When the project is a table or map. */
export function requireChart(project: StudioProject): ChartSpec {
  const chart = chartOf(project.spec);
  if (chart) return chart;
  throw new OperationRefusedError('This edit requires a chart.');
}

/** Reads a note reference. @throws OperationInputError When ref does not name a note. */
export function readAnnotationRef(
  input: unknown,
  field: 'ref' = 'ref',
): Extract<ChartRef, { kind: 'annotation' }> {
  const ref = readRef(input, field);
  if (ref.kind === 'annotation' && ref.id !== '') return ref;
  throw new OperationInputError('“ref” must name an annotation.');
}

/** Names a note for history. @throws Never. */
export function noteLabel(text: string): string {
  return text === '' ? 'the note' : `the note “${text}”`;
}

/** Formats an anchor for a typed field. @throws Never. */
export function anchorText(value: string | number): string {
  if (typeof value !== 'string') return String(value);
  const isoDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
  return isoDateTime.test(value) && Number.isFinite(Date.parse(value)) ? value.slice(0, 10) : value;
}
/** Finds exactly one note. @throws OperationRefusedError When the id is absent or repeated. */
export function findNote(chart: ChartSpec, id: string): { note: Annotation; index: number } {
  const matches = (chart.annotations ?? []).flatMap((note, index) =>
    note.id === id ? [{ note, index }] : [],
  );
  if (!matches.length)
    throw new OperationRefusedError(`There is no note with id “${id}” in this chart.`);
  if (matches.length > 1) throw new OperationRefusedError(`More than one note has the id “${id}”.`);
  return matches[0];
}
/** Chooses the numeric or date axes used by typed notes. @throws Never. */
export function noteAxes(chart: ChartSpec): { line?: 'x' | 'y'; range?: 'x' | 'y' } {
  const x = ['quantitative', 'temporal'].includes(chart.encoding.x?.type ?? '');
  const y = ['quantitative', 'temporal'].includes(chart.encoding.y?.type ?? '');
  return {
    ...(chart.encoding.y?.type === 'quantitative'
      ? { line: 'y' as const }
      : x
        ? { line: 'x' as const }
        : {}),
    ...(x ? { range: 'x' as const } : y ? { range: 'y' as const } : {}),
  };
}
