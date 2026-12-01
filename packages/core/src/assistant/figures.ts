/** Checks drafted figures against prepared rows and computations at their source display precision. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { resolveNumberFormatter } from '@opendata-ai/openchart-core';
import { readAssignment } from '../chart-types/assign';
import { fieldType } from '../document';
import { decimalsIn } from '../number-format';
import { readObject, readOptional, readString } from '../operations/define';
import { type OperationCall, OperationInputError, type OperationName } from '../operations/types';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import type { ComputeResult } from './compute';

/** Rows and computations available to support drafted figures. */
export interface FigureSource {
  project: StudioProject;
  computed: readonly ComputeResult[];
}
/** The first unsupported figure, or approval when all figures have support. */
export type FigureCheck = { ok: true } | { ok: false; figure: string; message: string };

interface DisplayFormat {
  format?: string;
  prefix?: string;
  suffix?: string;
}
interface FigureColumn {
  values: number[];
  decimals: number;
  formats: DisplayFormat[];
}
const FIGURE =
  /(?:(?<![\p{L}\p{N}])[+−-])?(?:\d{1,3}(?:,\d{3})+|\d+|\.\d+)(?:\.\d+)?(?:e[+-]?\d+)?%?/giu;
const DOCUMENT_AREA = 'document';

function numericValue(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return Number.NaN;
  return Number(value.replaceAll(',', '').replaceAll('−', '-').replace(/%$/, ''));
}

function columnFormats(project: StudioProject): Map<string, DisplayFormat[]> {
  const formats = new Map<string, DisplayFormat[]>();
  const add = (field: string, format: DisplayFormat) =>
    formats.set(field, [...(formats.get(field) ?? []), format]);
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const child of value) visit(child);
      return;
    }
    if (!isPlainObject(value)) return;
    const field = typeof value.field === 'string' ? value.field : value.key;
    if (typeof field === 'string' && typeof value.format === 'string' && value.format.length > 0)
      add(field, { format: value.format });
    for (const child of Object.values(value)) visit(child);
  };
  const { spec } = project;
  if ('encoding' in spec) visit(spec.encoding);
  if ('columns' in spec) visit(spec.columns);
  if ('points' in spec && spec.points) {
    const { data: _rows, ...settings } = spec.points;
    visit(settings);
  }
  if ('labels' in spec && typeof spec.labels === 'object' && spec.labels.format) {
    const { format, prefix, suffix } = spec.labels;
    for (const field of readAssignment(spec, project.recipe).values ?? [])
      add(field, { format, prefix, suffix });
  }
  return formats;
}

function preparedColumns(
  rows: DataRow[],
  project: StudioProject,
  formats: Map<string, DisplayFormat[]>,
): Map<string, FigureColumn> {
  const columns = new Map<string, FigureColumn>();
  for (const field of new Set(rows.flatMap(Object.keys))) {
    const type = fieldType(rows, field, project.spec.fields);
    const values = rows
      .flatMap((row) => {
        const value = row[field];
        if (
          type === 'date' &&
          (typeof value === 'string' || typeof value === 'number' || value instanceof Date)
        )
          return [new Date(value).getUTCFullYear()];
        return type === 'number' ? [numericValue(value)] : [];
      })
      .filter(Number.isFinite);
    columns.set(field, {
      values,
      decimals: decimalsIn(values),
      formats: type === 'number' ? (formats.get(field) ?? []) : [],
    });
  }
  return columns;
}

function computedColumns(
  table: ComputeResult,
  prepared: Map<string, FigureColumn>,
): FigureColumn[] {
  return table.columns.map((field) => {
    const values = table.rows.map((row) => numericValue(row[field])).filter(Number.isFinite);
    const parent =
      table.sources?.[field] === undefined ? undefined : prepared.get(table.sources[field]);
    return {
      values,
      decimals: parent?.decimals ?? decimalsIn(values),
      formats: parent?.formats ?? [],
    };
  });
}

function boundedText(text: string, phrases: Iterable<string>): string {
  for (const phrase of [...new Set(phrases)].sort((a, b) => b.length - a.length)) {
    if (!phrase) continue;
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'gu'), ' ');
  }
  return text;
}

function claims(text: string, project: StudioProject, rows: DataRow[]): string[] {
  const names = [...project.source.flatMap(Object.keys), ...rows.flatMap(Object.keys)].filter(
    (name) => !/^\d+$/.test(name),
  );
  const categories: string[] = [];
  for (const field of new Set(rows.flatMap(Object.keys))) {
    if (fieldType(rows, field, project.spec.fields) !== 'text') continue;
    for (const row of rows) if (typeof row[field] === 'string') categories.push(row[field]);
  }
  return [...boundedText(boundedText(text, names), categories).matchAll(FIGURE)].map(
    ([figure]) => figure,
  );
}

function rounded(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  return Math.round((Math.abs(value) + Number.EPSILON * Math.abs(value)) * scale) / scale;
}

function formattedMatch(value: number, claimed: number, display: DisplayFormat): boolean {
  const formatter = resolveNumberFormatter(display.format);
  if (!formatter) return false;
  const formatted = `${display.prefix ?? ''}${formatter(Math.abs(value))}${display.suffix ?? ''}`;
  const figures = [...formatted.matchAll(FIGURE)];
  if (figures.length !== 1) return false;
  const figure = figures[0][0];
  const places = (figure.split('.')[1] ?? '').replace(/(?:e.*|%)$/i, '').length;
  return (
    rounded(numericValue(figure), places) === rounded(claimed, places) ||
    formatter(Math.abs(value)) === formatter(claimed)
  );
}

function supports(figure: string, column: FigureColumn): boolean {
  const claimed = Math.abs(numericValue(figure));
  return column.values.some((value) => {
    if (
      column.formats.length
        ? column.formats.some((format) => formattedMatch(value, claimed, format))
        : rounded(value, column.decimals) === rounded(claimed, column.decimals)
    )
      return true;
    return (
      figure.endsWith('%') &&
      rounded(value * 100, column.decimals - 2) === rounded(claimed, column.decimals - 2)
    );
  });
}

/**
 * Checks drafted figures at every column's display precision, including computed source lineage.
 * @throws Never for a valid source.
 */
export function checkFigures(text: string, source: FigureSource): FigureCheck {
  const { project, computed } = source;
  const points = 'points' in project.spec ? (project.spec.points?.data ?? []) : [];
  const rows = [...project.spec.data, ...points];
  const figures = claims(text, project, rows);
  if (!figures.length) return { ok: true };
  const prepared = preparedColumns(rows, project, columnFormats(project));
  const columns = [
    ...prepared.values(),
    ...computed.flatMap((table) => computedColumns(table, prepared)),
  ];
  for (const figure of figures) {
    if (!columns.some((column) => supports(figure, column)))
      return {
        ok: false,
        figure,
        message: `The figure “${figure}” is not supported. Use a value from the data, or compute it with compute_rows first.`,
      };
  }
  return { ok: true };
}

/** Exposed operations with reader-facing prose that needs figure checks. */
export const DRAFTING_OPERATIONS: readonly OperationName[] = [
  'annotation.add',
  'annotation.update',
  'axis.setTitle',
  'tableColumn.setHeading',
  'text.set',
  'text.setAltText',
  'tooltip.set',
  `${DOCUMENT_AREA}.rename`,
];

function tooltipTitles(input: unknown): string[] {
  const fields = readObject(input, []).fields;
  if (!Array.isArray(fields)) throw new OperationInputError('“fields” must be an array.');
  return fields.flatMap((field) => {
    const title = readOptional(field, 'title', readString);
    return title === undefined ? [] : [title];
  });
}

function draftingText(call: OperationCall): string[] {
  if (call.name === 'annotation.add') return [readString(call.input, ['draft', 'text'])];
  if (call.name === 'tooltip.set') return tooltipTitles(call.input);
  if (call.name === 'tableColumn.setHeading') return [readString(call.input, 'heading')];
  if (call.name === 'axis.setTitle' || call.name === `${DOCUMENT_AREA}.rename`)
    return [readString(call.input, 'title')];
  if (call.name === 'text.set') {
    const key = readString(call.input, 'key');
    if (key === 'source' || key === 'byline') return [];
  }
  if (call.name !== 'annotation.update') return [readString(call.input, 'text')];
  const changes = readObject(call.input, 'changes');
  return ['text', 'label'].flatMap((field) => {
    const text = readOptional(changes, field, readString);
    return text === undefined ? [] : [text];
  });
}

/** Checks prose before applying a drafting call. @throws {OperationInputError} When a prose field has the wrong type. */
export function checkDraftingCall(call: OperationCall, source: FigureSource): FigureCheck {
  if (!DRAFTING_OPERATIONS.includes(call.name)) return { ok: true };
  for (const text of draftingText(call)) {
    const checked = checkFigures(text, source);
    if (!checked.ok) return checked;
  }
  return { ok: true };
}
