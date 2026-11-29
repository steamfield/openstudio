/** Whether a table is wider than the phone preview in its phone layout. Pure. */

import { estimateTextWidth, type TableLayout, type TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';

/** The toolbar's Phone preset width in pixels (`WIDTH_PRESETS` in `src/editor/CanvasToolbar.tsx`). */
export const PHONE_PREVIEW_WIDTH = 320;

/** The engine's floor for any column's width (`MIN_COLUMN_WIDTH` in its table compiler). */
const MIN_COLUMN_WIDTH = 60;

/**
 * The horizontal cell padding the engine adds to a column at condensed density, both sides
 * together (`cellPaddingX('condensed')`). The engine condenses every table narrower than 560 px
 * unless `spec.density` is set.
 */
const CONDENSED_CELL_PADDING_X = 24;

/** The font weights the engine uses for headings and cells when it sizes columns. */
const HEADING_FONT_WEIGHT = 600;
const CELL_FONT_WEIGHT = 400;

/** Any compile height; only the table's width matters here. */
const COMPILE_HEIGHT = 600;

/** Column kinds whose width the engine fixes regardless of their text. */
const FIXED_CELL_TYPES = new Set(['sparkline', 'image', 'flag']);

/** The widest run of characters in `text` with no space to break at, in pixels. */
function widestWordWidth(text: string, fontSize: number, fontWeight: number): number {
  return Math.max(
    0,
    ...text.split(/\s+/).map((word) => estimateTextWidth(word, fontSize, fontWeight)),
  );
}

/**
 * The pixels the engine gives an explicit column width at `totalWidth`: `Npx` and a bare number
 * are pixels, `N%` is that share of the table. Null when the width is not of those forms.
 */
function explicitPixelWidth(width: string | undefined, totalWidth: number): number | null {
  const match = width?.match(/^(\d+(?:\.\d+)?)(px|%)?$/);
  if (!match) return null;
  const amount = Number(match[1]);
  return match[2] === '%' ? Math.round((amount / 100) * totalWidth) : amount;
}

/** The narrowest a text column can be before a word is cut: its widest word plus padding. */
function textColumnMinimum(layout: TableLayout, columnIndex: number): number {
  const fontSize = layout.theme.fonts.sizes.body;
  const heading = widestWordWidth(layout.columns[columnIndex].label, fontSize, HEADING_FONT_WEIGHT);
  const cells = layout.rows.map((row) =>
    widestWordWidth(row.cells[columnIndex].formattedValue, fontSize, CELL_FONT_WEIGHT),
  );
  const widest = Math.max(heading, ...cells);
  return Math.max(MIN_COLUMN_WIDTH, widest + CONDENSED_CELL_PADDING_X);
}

/** The narrowest column `columnIndex` of `spec` can be. */
function columnMinimum(
  spec: TableSpec,
  layout: TableLayout,
  columnIndex: number,
  totalWidth: number,
): number {
  const { width } = spec.columns[columnIndex];
  const explicit = explicitPixelWidth(width, totalWidth);
  if (explicit !== null) return Math.max(MIN_COLUMN_WIDTH, explicit);
  const resolved = layout.columns[columnIndex];
  if (width || FIXED_CELL_TYPES.has(resolved.cellType)) return resolved.width;
  return textColumnMinimum(layout, columnIndex);
}

/**
 * True only when `mobileLayout` is `scroll` and the columns' minimum widths sum past `width`.
 * `compileTable` scales column widths to fit, so its widths alone never show an overflow. A
 * column's minimum is the width `compileTable` resolves for sparkline, image and flag columns,
 * the explicit pixel width for a column with one, and for any other column the larger of the
 * engine's minimum column width and its widest unbreakable word among the heading and first-page
 * cells, plus condensed cell padding.
 */
export function overflowsPhone(spec: TableSpec, width: number = PHONE_PREVIEW_WIDTH): boolean {
  if (spec.mobileLayout !== 'scroll') return false;
  const layout = compileTable(spec, { width, height: COMPILE_HEIGHT, onWarn: () => {} });
  const total = spec.columns.reduce(
    (sum, _column, index) => sum + columnMinimum(spec, layout, index, width),
    0,
  );
  return total > width;
}
