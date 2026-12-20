/** The complete static table promised in Publish and to agents. Interactive embeds keep their own state. */
import { BREAKPOINT_COMPACT_MAX, type TableSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import {
  DEFAULT_IMAGE_OPTIONS,
  imageSpec,
  largestScale,
  MAX_IMAGE_DIMENSION,
} from '../export-options';
import { svgBounds } from '../render-report/svg-bounds';
import type { SupportedSpec } from '../spec-kind';
import { totalChoices } from './totals';

/** Only an oversized image can be replaced by a labelled excerpt in an embed. */
export class TableImageSizeError extends ProjectFormatError {}

// The tightest density uses 24px of content and 8px padding on each side.
const MIN_ROW_HEIGHT = 40;

/** Reject clearly oversized images before mounting or compiling every row. */
export function tableTooLarge(spec: TableSpec, width: number): boolean {
  const minimum = (spec.data.length + 1) * MIN_ROW_HEIGHT;
  return minimum > MAX_IMAGE_DIMENSION || !largestScale(width, minimum);
}

/**
 * Prepare a copy of an image spec, including every prepared row in saved order.
 * @throws {TableImageSizeError} When even the tightest possible drawing is too large.
 */
export function staticImage(spec: SupportedSpec, width: number): SupportedSpec {
  if (!('type' in spec) || spec.type !== 'table') return spec;
  if (tableTooLarge(spec, width))
    throw new TableImageSizeError(
      'Too many rows for a table image. Filter the table or download the reader CSV.',
    );
  const visible = new Set(staticColumns(spec, width));
  const hasTotal =
    spec.totalRow &&
    totalChoices(spec).some(({ index, selected }) => selected && visible.has(index));
  const label = typeof spec.totalRow === 'object' && spec.totalRow?.label;
  const totalRow = hasTotal
    ? { label: label || `Total · ${spec.data.length} ${spec.data.length === 1 ? 'row' : 'rows'}` }
    : undefined;
  return { ...spec, search: false, pagination: false, totalRow };
}

const EXCERPT_ROWS = 5;

/** The labelled first page used only when a complete table cannot fit the embed fallback. */
export function tableExcerpt(table: TableSpec, width: number) {
  const spec = imageSpec(table, DEFAULT_IMAGE_OPTIONS) as TableSpec;
  const drawnRows = Math.min(EXCERPT_ROWS, spec.data.length);
  const excerpt = `Excerpt showing ${drawnRows} of ${spec.data.length} rows.${spec.totalRow ? ' Totals omitted.' : ''}`;
  const subtitle = spec.chrome?.subtitle;
  const text = typeof subtitle === 'string' ? subtitle : subtitle?.text;
  // Both PNG renderers paginate after sorting and scaling, without drawing reader controls.
  spec.pagination = { pageSize: EXCERPT_ROWS };
  spec.search = false;
  spec.totalRow = false;
  spec.chrome = { ...spec.chrome, subtitle: text ? `${excerpt} ${text}` : excerpt };
  return { excerpt, frame: { spec, width, drawnRows } };
}

/** The static renderer omits detail-only columns because the reader cannot expand them. */
export function staticColumns(spec: TableSpec, width: number): number[] {
  const all = spec.columns.map((_, index) => index);
  if (width >= BREAKPOINT_COMPACT_MAX || spec.mobileLayout === 'scroll') return all;
  const leading = all.filter((i) => (spec.columns[i].priority ?? (i === 0 ? 1 : 2)) === 1);
  return leading.length ? leading : all.slice(0, 1);
}

/** A proof of the promised table, including selected totals lost to a narrow layout. */
export function tableImageScope(
  spec: TableSpec,
  width: number,
  withheld?: ReadonlySet<string>,
): string {
  const visible = new Set(staticColumns(spec, width));
  const sums = new Set(
    spec.totalRow
      ? totalChoices(spec)
          .filter((c) => c.selected)
          .map((c) => c.index)
      : [],
  );
  const omitted = spec.columns.flatMap(({ label, key }, i) =>
    visible.has(i) || withheld?.has(key)
      ? []
      : [(label || key) + (sums.has(i) ? ' (including total)' : '')],
  );
  const listed = withheld
    ? omitted.slice(0, 20).map((name) => JSON.stringify(name.slice(0, 100)))
    : omitted;
  if (listed.length < omitted.length) listed.push('more columns omitted');
  const rows = spec.data.length;
  return [
    `${rows} ${rows === 1 ? 'row' : 'rows'} in saved order, across all pages. Search is ignored.`,
    ...(omitted.length ? [`Omitted at ${width} px: ${listed.join(', ')}.`] : []),
  ].join(' ');
}

/**
 * Check OpenChart's emitted row groups before giving the drawing to a rasterizer.
 * Only an embed excerpt supplies a row count. Full images must include every page.
 * @throws {TableImageSizeError} When the measured bounds exceed the image limit.
 * @throws {ProjectFormatError} When the SVG missed a row or a visible column.
 */
export function verifyTableImage(
  spec: TableSpec,
  width: number,
  svg: string,
  expectedRows = spec.data.length,
) {
  const bounds = svgBounds(svg);
  const { width: w, height: h } = bounds;
  if (w > MAX_IMAGE_DIMENSION || h > MAX_IMAGE_DIMENSION || !largestScale(w, h))
    throw new TableImageSizeError(
      'The table image is too large. Filter the table or download the reader CSV.',
    );
  const rows = svg.match(/ class="oc-table-row"/g)?.length ?? 0;
  const header = svg.split('class="oc-table-body"', 1)[0];
  const columns = header.match(/ data-column="/g)?.length ?? 0;
  if (rows !== expectedRows || columns !== staticColumns(spec, width).length)
    throw new ProjectFormatError(
      'The image does not show the expected rows and columns. Choose a wider size or download the reader CSV.',
    );
  return bounds;
}
