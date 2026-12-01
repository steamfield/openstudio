/** Checks drafted prose against figures in prepared rows and this reply's computations. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { resolveNumberFormatter } from '@opendata-ai/openchart-core';
import { fieldType } from '../document';
import { readObject, readOptional, readString } from '../operations/define';
import type { OperationCall, OperationName } from '../operations/types';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import type { ComputeResult } from './compute';

/** Data sources against which drafted numbers are verified. */
export interface FigureSource {
  project: StudioProject;
  computed: readonly ComputeResult[];
}

/** The first unsupported figure, or approval when all figures have support. */
export type FigureCheck = { ok: true } | { ok: false; figure: string; message: string };

const FIGURE = /[+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[+-]?\d+)?%?|[+−-]?\.\d+%?/gi;

function numericValue(figure: string): number {
  return Number(figure.replaceAll(',', '').replaceAll('−', '-').replace(/%$/, ''));
}

function columnFormats(project: StudioProject): Map<string, string> {
  const formats = new Map<string, string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const child of value) visit(child);
      return;
    }
    if (!isPlainObject(value)) return;
    const field = typeof value.field === 'string' ? value.field : value.key;
    if (typeof field === 'string' && typeof value.format === 'string' && !formats.has(field))
      formats.set(field, value.format);
    for (const child of Object.values(value)) visit(child);
  };
  const { spec } = project;
  if ('encoding' in spec) visit(spec.encoding);
  if ('columns' in spec) visit(spec.columns);
  if ('points' in spec && spec.points) {
    const { data: _rows, ...settings } = spec.points;
    visit(settings);
  }
  return formats;
}

function addNumber(value: unknown, format: string | undefined, supported: Set<number>): void {
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^[+−-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
        ? numericValue(value)
        : Number.NaN;
  if (!Number.isFinite(number)) return;
  supported.add(number);
  if (!format) return;
  const displayed = resolveNumberFormatter(format)?.(number);
  if (!displayed) return;
  const figures = [...displayed.matchAll(FIGURE)];
  if (figures.length === 1) supported.add(numericValue(figures[0][0]));
}

function addRows(
  rows: DataRow[],
  project: StudioProject,
  formats: Map<string, string>,
  supported: Set<number>,
): void {
  const columns = new Set(rows.flatMap(Object.keys));
  for (const column of columns) {
    const date = fieldType(rows, column, project.spec.fields) === 'date';
    for (const row of rows) {
      const value = row[column];
      if (
        date &&
        (typeof value === 'string' || typeof value === 'number' || value instanceof Date)
      ) {
        const year = new Date(value).getUTCFullYear();
        if (Number.isFinite(year)) supported.add(year);
      } else addNumber(value, formats.get(column), supported);
    }
  }
}

/**
 * Checks each number against raw values and values rounded by the column's display format.
 * Unformatted values retain their own decimals; text never chooses a rounding tolerance.
 * @throws Never for a valid source.
 */
export function checkFigures(text: string, source: FigureSource): FigureCheck {
  const { project, computed } = source;
  const prepared = project.spec.data;
  const pointRows = 'points' in project.spec ? (project.spec.points?.data ?? []) : [];
  const columnNames = new Set([
    ...project.source.flatMap(Object.keys),
    ...prepared.flatMap(Object.keys),
    ...pointRows.flatMap(Object.keys),
    ...computed.flatMap((table) => table.columns),
  ]);
  let prose = text;
  // Remove whole column names before scanning so digits in their names remain usable in prose.
  for (const name of [...columnNames].sort((a, b) => b.length - a.length)) {
    if (name) prose = prose.split(name).join(' ');
  }
  const figures = [...prose.matchAll(FIGURE)];
  if (!figures.length) return { ok: true };
  const formats = columnFormats(project);
  const supported = new Set<number>();
  addRows(prepared, project, formats, supported);
  addRows(pointRows, project, formats, supported);
  for (const table of computed) addRows(table.rows, project, formats, supported);
  for (const [figure] of figures) {
    if (!supported.has(numericValue(figure)))
      return {
        ok: false,
        figure,
        message: `The figure “${figure}” is not supported by the chart data or this reply's computations.`,
      };
  }
  return { ok: true };
}

/** Exposed drafting operations checked before applying this lane's tool calls. */
export const DRAFTING_OPERATIONS: readonly OperationName[] = [
  'annotation.add',
  'annotation.update',
  'text.set',
  'text.setAltText',
];

function draftingText(call: OperationCall): string[] {
  if (call.name === 'annotation.add') return [readString(call.input, ['draft', 'text'])];
  if (call.name !== 'annotation.update') return [readString(call.input, 'text')];
  const changes = readObject(call.input, 'changes');
  return ['text', 'label'].flatMap((field) => {
    const text = readOptional(changes, field, readString);
    return text === undefined ? [] : [text];
  });
}

/**
 * Checks every prose field of a drafting call, leaving other calls untouched.
 * @throws {OperationInputError} When a drafting prose field has the wrong type.
 */
export function checkDraftingCall(call: OperationCall, source: FigureSource): FigureCheck {
  if (!DRAFTING_OPERATIONS.includes(call.name)) return { ok: true };
  for (const text of draftingText(call)) {
    const checked = checkFigures(text, source);
    if (!checked.ok) return checked;
  }
  return { ok: true };
}
