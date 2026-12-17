/** The bar or column an author clicked, named by its category, and where it sits in the chart. */
import type { ChartSpec, DataRow } from '@opendata-ai/openchart-core';
import { deriveChartType } from '@openstudio/core/chart-type';
import { seriesField } from '@openstudio/core/chart-types/shape';
import { encodingRows } from '@openstudio/core/composition';
import type { AnnotationDraft } from '@openstudio/core/operations/annotate';
import { categoryField } from '@openstudio/core/series-style';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';

/**
 * A clicked mark named by its category field and value, never by position or a generated id.
 * It is editor state only and never saved. @throws Never.
 */
export interface SelectedMark {
  field: string;
  category: string;
}

/** A selected mark resolved in the current chart: its one row's measured value and its axes. @throws Never. */
export interface MarkTarget extends SelectedMark {
  /** The measured value of the mark's row. */
  value: number;
  /** The axis that draws the categories. */
  categoryAxis: 'x' | 'y';
  /** The axis that measures the value. */
  valueAxis: 'x' | 'y';
  /** What the author calls one mark of this chart. */
  noun: 'bar' | 'column';
}

const CATEGORY_TYPES = ['nominal', 'ordinal'];

/** The axes of a single-series Bar or Column with categories and measured values, else null. */
function barAxes(chart: ChartSpec): Omit<MarkTarget, keyof SelectedMark | 'value'> | null {
  const type = deriveChartType(chart);
  if ((type !== 'bar' && type !== 'column') || seriesField(chart)) return null;
  const field = categoryField(chart);
  if (!field || chart.fields?.[field]?.role === 'identity') return null;
  const categoryAxis = chart.encoding.x?.field === field ? 'x' : 'y';
  const valueAxis = categoryAxis === 'x' ? 'y' : 'x';
  const category = chart.encoding[categoryAxis];
  const value = chart.encoding[valueAxis];
  if (category?.field !== field || !CATEGORY_TYPES.includes(category.type)) return null;
  if (value?.type !== 'quantitative' || typeof value.field !== 'string') return null;
  return { categoryAxis, valueAxis, noun: type };
}

/** A finite measured number, or null for a blank or non-numeric cell. */
function measured(cell: unknown): number | null {
  if (typeof cell !== 'number' && (typeof cell !== 'string' || !cell.trim())) return null;
  const value = typeof cell === 'number' ? cell : Number(cell);
  return Number.isFinite(value) ? value : null;
}

/**
 * Resolves a selected mark in `spec`: it must be a single-series Bar or Column on the same category
 * field, with exactly one prepared row for the category and a measured value in that row.
 * @returns The target, or null when the mark is ambiguous, gone or on an unsupported chart.
 * @throws Never.
 */
export function markTargetOf(spec: SupportedSpec, mark: SelectedMark): MarkTarget | null {
  const chart = chartOf(spec);
  const axes = chart && barAxes(chart);
  if (!chart || !axes || categoryField(chart) !== mark.field) return null;
  if (!mark.category.trim()) return null;
  let prepared: DataRow[];
  try {
    prepared = encodingRows(chart);
  } catch (cause) {
    // An edit must still replace the project when its old selection cannot be resolved.
    console.error('Could not resolve the selected mark after chart transforms.', cause);
    return null;
  }
  const rows = prepared.filter((row) => String(row[mark.field]) === mark.category);
  const [row] = rows;
  if (rows.length !== 1 || !row) return null;
  const valueField = chart.encoding[axes.valueAxis]?.field;
  const value = typeof valueField === 'string' ? measured(row[valueField]) : null;
  return value === null ? null : { ...mark, value, ...axes };
}

/**
 * Names the mark behind a clicked row by the chart's category binding.
 * @returns The mark, or null when the row has no category or names no single mark in `spec`.
 * @throws Never.
 */
export function markFromDatum(spec: SupportedSpec, datum: DataRow): SelectedMark | null {
  const chart = chartOf(spec);
  const field = chart && categoryField(chart);
  const cell = field ? datum[field] : undefined;
  if (!field || cell === null || cell === undefined) return null;
  const mark = { field, category: String(cell) };
  return markTargetOf(spec, mark) ? mark : null;
}

/** A text note anchored at the mark's category and measured value, for `annotation.add`. @throws Never. */
export function markNoteDraft(target: MarkTarget, text: string): AnnotationDraft {
  const anchors = {
    [target.categoryAxis]: target.category,
    [target.valueAxis]: String(target.value),
  };
  return { kind: 'text', axis: target.valueAxis, x: anchors.x ?? '', y: anchors.y ?? '', text };
}

/** Keeps a selected mark only while `spec` still resolves it. @throws Never. */
export function markAfterEdit(mark: SelectedMark | null, spec: SupportedSpec): SelectedMark | null {
  return mark && markTargetOf(spec, mark) ? mark : null;
}
