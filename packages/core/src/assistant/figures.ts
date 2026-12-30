/** Checks drafted figures against prepared rows and computations at their source display precision. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { resolveNumberFormatter } from '@opendata-ai/openchart-core';
import { readAssignment } from '../chart-types/assign';
import { fieldType } from '../document';
import { decimalsIn } from '../number-format';
import { operations } from '../operations/registry';
import {
  type OperationCall,
  OperationInputError,
  type OperationName,
  OperationRefusedError,
} from '../operations/types';
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import type { ComputeResult } from './compute';
import { type DraftField, periodClaims, periodFields } from './period-claims';
import { withheldColumns } from './withheld';

/** Rows and computations available to support drafted figures. */
export interface FigureSource {
  project: StudioProject;
  computed: readonly ComputeResult[];
  /** The project after the batch's proposed mapping changes. */
  proposed?: StudioProject;
  sourceAccepted?: boolean;
  /** Only year inputs of successful comparisons from this reply. */
  comparisonYears?: readonly string[];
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
/** Capitals joined to one or two digits name something (QA2, CO2, G20), except a quarter, half or fiscal year. */
const NAMED_DIGITS =
  /(?<![\p{L}\p{N}])(?!(?:[QHR]|FY|CY)\d)\p{Lu}{1,5}\d{1,2}(?![\p{L}\p{N}%]|[.,]\d)/gu;
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));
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
  periods: Set<string>,
): Map<string, FigureColumn> {
  const columns = new Map<string, FigureColumn>();
  for (const field of new Set(rows.flatMap(Object.keys))) {
    const type = fieldType(rows, field, project.spec.fields);
    if (periods.has(field) || type !== 'number') continue;
    const values = rows.map((row) => numericValue(row[field])).filter(Number.isFinite);
    columns.set(field, {
      values,
      decimals: decimalsIn(values),
      formats: formats.get(field) ?? [],
    });
  }
  return columns;
}

function computedColumns(
  table: ComputeResult,
  prepared: Map<string, FigureColumn>,
  periods: Set<string>,
): FigureColumn[] {
  return table.columns
    .filter((field) => !periods.has(table.sources?.[field] ?? field))
    .map((field) => {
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

function claims(
  text: string,
  project: StudioProject,
  rows: DataRow[],
  periods?: Set<string>,
): string[] {
  const names = [...project.source.flatMap(Object.keys), ...rows.flatMap(Object.keys)].filter(
    (name) => !/^\d+$/.test(name),
  );
  const categories: string[] = [];
  for (const field of new Set(rows.flatMap(Object.keys))) {
    if (periods?.has(field) || fieldType(rows, field, project.spec.fields) !== 'text') continue;
    for (const row of rows)
      if (
        typeof row[field] === 'string' &&
        (!/^\d{4}$/.test(row[field]) || text.trim() === row[field])
      )
        categories.push(row[field]);
  }
  const unnamed = boundedText(boundedText(text, names), categories).replace(NAMED_DIGITS, (name) =>
    CURRENCIES.has(name.replace(/\d+$/, '')) ? name : ' ',
  );
  return [...unnamed.matchAll(FIGURE)].map(([figure]) => figure);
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
  const signed = numericValue(figure);
  const claimed = Math.abs(signed);
  return column.values.some((value) => {
    // An unsigned magnitude can describe a fall. An explicit sign is part of the claim.
    if ((signed < 0 && value >= 0) || (figure.startsWith('+') && value < 0)) return false;
    if (
      column.formats.length
        ? column.formats.some((format) => formattedMatch(value, claimed, format))
        : rounded(value, column.decimals) === rounded(claimed, column.decimals)
    )
      return true;
    const places = Math.max(0, column.decimals - 2);
    return figure.endsWith('%') && rounded(value * 100, places) === rounded(claimed, places);
  });
}

/**
 * Checks drafted figures at every column's display precision, including computed source lineage.
 * @throws Never for a valid source.
 */
export function checkFigures(text: string, source: FigureSource, draft?: DraftField): FigureCheck {
  const project = source.proposed ?? source.project;
  const { computed } = source;
  const problem = preparationProblem(project);
  if (problem) {
    const [figure] = claims(text, project, []);
    return figure ? { ok: false, figure, message: problem } : { ok: true };
  }
  if (!/\d/.test(text)) return { ok: true };
  const points = 'points' in project.spec ? (project.spec.points?.data ?? []) : [];
  const rows = [...project.spec.data, ...points];
  const { fields: excluded, labels } = periodFields(project);
  const withheld = withheldColumns(project);
  for (const name of withheld.points) excluded.add(name);
  // Match complete names like FY2024 and 2019-2022 before parsing their digits as calendar years.
  const names: string[] = [];
  for (const field of labels) {
    if (withheld.points.has(field)) continue;
    for (const row of rows) {
      const value = row[field];
      if (typeof value === 'string' && !Number.isFinite(numericValue(value))) names.push(value);
    }
  }
  const checked = periodClaims(boundedText(text, names), source, draft);
  if (checked.ambiguous)
    return {
      ok: false,
      figure: checked.ambiguous,
      message: `“${text.trim()}” is ambiguous. Write “sales in ${checked.ambiguous}” to refer to the year.`,
    };
  if (!/\d/.test(checked.text)) return { ok: true };
  const figures = claims(checked.text, project, rows, excluded);
  if (!figures.length) return { ok: true };
  const prepared = preparedColumns(rows, project, columnFormats(project), excluded);
  const columns = [
    ...prepared.values(),
    ...computed.flatMap((table) => computedColumns(table, prepared, excluded)),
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
  'sequence.set',
  'sequence.edit',
  'tableColumn.setHeading',
  'text.set',
  'text.setAltText',
  'tooltip.set',
  `${DOCUMENT_AREA}.rename`,
];

function prose(field: string, text: unknown) {
  return typeof text === 'string' ? [{ field, text }] : [];
}

function draftingText(name: OperationName, input: unknown): { field: string; text: string }[] {
  if (typeof input === 'string') return prose('title', input);
  if (!isPlainObject(input)) return [];
  if (name === 'text.set' && typeof input.key === 'string')
    return input.key === 'source' || input.key === 'byline' ? [] : prose(input.key, input.text);
  if (name === 'axis.setTitle') return prose(String(input.axis), input.title);
  if (
    name === 'tableColumn.setHeading' &&
    isPlainObject(input.target) &&
    isPlainObject(input.target.ref)
  )
    return prose(String(input.target.ref.field), input.value);
  if (name === 'sequence.set' || name === 'sequence.edit') {
    const sequence = isPlainObject(input.sequence) ? input.sequence : input;
    const names = Array.isArray(sequence.steps)
      ? sequence.steps.flatMap((step) =>
          isPlainObject(step) ? prose('name', step.name ?? step.id) : [],
        )
      : prose('name', sequence.name ?? (sequence.insert ? sequence.stepId : undefined));
    const notes = Array.isArray(sequence.annotations) ? sequence.annotations : [];
    return [
      ...names,
      ...notes.flatMap((note) =>
        isPlainObject(note)
          ? ['text', 'label', 'subtitle'].flatMap((key) => prose(key, note[key]))
          : [],
      ),
    ];
  }
  if (name === 'tooltip.set' && Array.isArray(input.fields))
    return input.fields.flatMap((field) =>
      isPlainObject(field) ? prose('title', field.title) : [],
    );
  if (name === 'annotation.update' && isPlainObject(input.changes))
    return [...prose('text', input.changes.text), ...prose('label', input.changes.label)];
  return prose(name === 'text.setAltText' ? 'alt' : 'text', input.text);
}

/** Checks parsed prose before applying a drafting call; invalid input is left for apply. */
export function checkDraftingCall(call: OperationCall, source: FigureSource): FigureCheck {
  if (!DRAFTING_OPERATIONS.includes(call.name)) return { ok: true };
  let parsed: unknown;
  try {
    parsed = operations[call.name].parse(call.input);
  } catch (cause) {
    if (!(cause instanceof OperationInputError || cause instanceof OperationRefusedError))
      throw cause;
    // Apply reports parse failures through the operation error path.
    return { ok: true };
  }
  for (const { text, field } of draftingText(call.name, parsed)) {
    const checked = checkFigures(text, source, { operation: call.name, field });
    if (!checked.ok) return checked;
  }
  return { ok: true };
}
