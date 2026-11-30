/** Which "Show as" options a table column's values support, and the reason for each one that does not. */

import { type ColumnConfig, resolveTheme, type TableSpec } from '@opendata-ai/openchart-core';
import { type ColumnValues, columnValues } from './column-values';

/** Every way a column's cells can be drawn, in the order "Show as" lists them. */
export const CELL_VISUALIZATIONS = [
  'plain',
  'bar',
  'heatmap',
  'delta',
  'sparkline',
  'image',
  'flag',
  'category',
] as const;

/** How a column's cells are drawn; ids are operation input, labels are UI. */
export type CellVisualization = (typeof CELL_VISUALIZATIONS)[number];

/**
 * The column's cell visualization in the engine's precedence, the one it draws when several are
 * set: sparkline, bar, delta, heatmap, image, flag, categoryColors, else plain.
 */
export function cellVisualization(column: ColumnConfig): CellVisualization {
  if (column.sparkline) return 'sparkline';
  if (column.bar) return 'bar';
  if (column.delta) return 'delta';
  if (column.heatmap) return 'heatmap';
  if (column.image) return 'image';
  if (column.flag) return 'flag';
  if (column.categoryColors) return 'category';
  return 'plain';
}

/** Whether one option fits a column: a refusal sentence and a short hint when it does not. */
export type CellFit = { fits: true } | { fits: false; reason: string; hint: string };

/** Decides one option's fit from the column's values and the Colored category limit. */
type FitRule = (values: ColumnValues, limit: number) => CellFit;

const FITS: CellFit = { fits: true };
const EMPTY: CellFit = { fits: false, reason: 'This column is empty.', hint: 'No values' };

function refuse(reason: string, hint: string): CellFit {
  return { fits: false, reason, hint };
}

/** Bar, Heatmap and Change: a number column whose values are not lists such as `[5]`. */
function numbersRule(optionName: string): FitRule {
  return ({ type, scalars }) =>
    type === 'number' && scalars
      ? FITS
      : refuse(`${optionName} needs a column of numbers.`, 'Needs numbers');
}

const FIT_RULES: Record<CellVisualization, FitRule> = {
  plain: () => FITS,
  bar: numbersRule('Bar'),
  heatmap: numbersRule('Heatmap'),
  delta: numbersRule('Change'),
  sparkline: ({ numberLists }) =>
    numberLists ? FITS : refuse('Sparkline needs a column of number lists.', 'Needs number lists'),
  image: ({ imageLinks }) =>
    imageLinks
      ? FITS
      : refuse(
          'Image needs links that start with https://, http:// or data:image/.',
          'Needs image links',
        ),
  flag: ({ countryCodes }) =>
    countryCodes
      ? FITS
      : refuse('Flag needs two-letter country codes, such as FR.', 'Needs country codes'),
  category: ({ distinct }, limit) =>
    distinct >= 1 && distinct <= limit
      ? FITS
      : refuse(
          `Colored category needs ${limit} or fewer different values.`,
          `Needs ${limit} or fewer values`,
        ),
};

/** At most this many values for Colored category: the categorical color count of `resolveTheme(spec.theme)`. */
export function categoryLimit(spec: TableSpec): number {
  // The engine cycles this palette, so more values than colors would repeat a color.
  return resolveTheme(spec.theme).colors.categorical.length;
}

/** One option's fit; a column with no values fits only Text. */
function fitOf(id: CellVisualization, values: ColumnValues, limit: number): CellFit {
  if (id !== 'plain' && values.presentCount === 0) return EMPTY;
  return FIT_RULES[id](values, limit);
}

function outOfRangeMessage(columnIndex: number, columnCount: number): string {
  if (columnCount === 0) return `Column ${columnIndex} is not in this table, which has no columns.`;
  return `Column ${columnIndex} is not in this table, which has columns 0 to ${columnCount - 1}.`;
}

/**
 * A fit or a reason for every option, in CELL_VISUALIZATIONS order, for the column at `columnIndex`.
 * @throws {RangeError} When `columnIndex` is not an index of `spec.columns`.
 */
export function cellVisualizationFit(
  spec: TableSpec,
  columnIndex: number,
): Record<CellVisualization, CellFit> {
  const column = Number.isInteger(columnIndex) ? spec.columns[columnIndex] : undefined;
  if (!column) throw new RangeError(outOfRangeMessage(columnIndex, spec.columns.length));
  const values = columnValues(spec, column.key);
  const limit = categoryLimit(spec);
  return Object.fromEntries(
    CELL_VISUALIZATIONS.map((id) => [id, fitOf(id, values, limit)]),
  ) as Record<CellVisualization, CellFit>;
}
