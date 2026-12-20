/** Generates compact SVG thumbnails for charts stored in the library. */

import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { CHART_TYPE_LABELS } from '@openstudio/core/chart-type';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { readChart } from './read-chart';
import type { ChartMeta } from './types';

// Lay out the plot at a normal chart width. The same SVG scales down into both library views.
const LIBRARY_SIZE = { width: 560, height: 350 };
const MAX_THUMBNAIL_BYTES = 16 * 1024;
const MAX_THUMBNAIL_ROWS = 2000;

// Keep the table's sort, formatting and scale domains. OpenChart paginates after sorting.
// Totals would suggest the excerpt is the entire table.
function tablePreview(spec: TableSpec): TableSpec {
  // OpenChart defaults to sorting by the first sortable bar. Keep that column
  // in the excerpt even when it comes after the first six.
  const columns = spec.columns.slice(0, 6);
  const rankedBy = spec.sort
    ? spec.columns.find((column) => column.key === spec.sort?.column)
    : spec.columns.find((column) => column.bar && column.sortable !== false);
  if (rankedBy && !columns.includes(rankedBy)) columns[columns.length - 1] = rankedBy;
  return structuredClone({
    ...spec,
    chrome: { logo: false },
    watermark: false,
    columns,
    pagination: { pageSize: 5 },
    search: false,
    totalRow: false,
  });
}

// OpenChart resolves defaults on its input. Strip the authored size and surrounding text
// on a copy so neither a saved height nor a series summary changes the preview's aspect.
function withoutDecoration(spec: ChartSpec, compact: boolean): ChartSpec {
  const {
    chrome: _chrome,
    annotations: _annotations,
    animation: _animation,
    width: _width,
    height: _height,
    ...rest
  } = spec;
  const authored = typeof rest.responsive === 'object' ? rest.responsive : {};
  const responsive = rest.responsive === false ? false : { ...authored, labelSummary: false };
  const clean: ChartSpec = structuredClone({ ...rest, responsive, chrome: { logo: false } });
  if (!compact) return clean;
  // With a crowded chart, spend the remaining space on the data marks.
  clean.display = 'sparkline';
  clean.labels = false;
  clean.endpointLabels = false;
  clean.legend = { show: false };
  for (const key of ['x', 'y'] as const) {
    const channel = clean.encoding[key];
    if (channel && 'field' in channel) channel.axis = false;
  }
  const color = clean.encoding.color;
  if (color && 'field' in color) color.legend = null;
  return clean;
}

function markOf(spec: ChartSpec): string {
  const mark = typeof spec.mark === 'string' ? spec.mark : spec.mark?.type;
  return mark ? `chart (${mark})` : 'chart';
}

/** A thumbnail's render size in CSS pixels. */
export interface ThumbnailSize {
  width: number;
  height: number;
}

/**
 * Render a library preview within the metadata budget, or a custom size for the
 * chart-only editor panels. Maps, oversized and unavailable previews use the type sketch.
 */
export function thumbnailFor(spec: SupportedSpec, size?: ThumbnailSize): string | null {
  // Only library previews include table excerpts. The assistant and Data step request charts.
  if ('type' in spec && (spec.type === 'map' || size !== undefined)) return null;
  const options = { ...(size ?? LIBRARY_SIZE), precision: 1, watermark: false };
  // Panel previews have a proportionally larger budget.
  const maxBytes = size
    ? MAX_THUMBNAIL_BYTES * Math.max(1, (size.width * size.height) / (128 * 80))
    : MAX_THUMBNAIL_BYTES;
  try {
    if (spec.data.length > MAX_THUMBNAIL_ROWS) return null;
    if ('type' in spec && (!spec.columns.length || !spec.data.length)) return null;
    const preview = 'type' in spec ? tablePreview(spec) : withoutDecoration(spec, false);
    const svg = renderStaticSVG(preview, options);
    const encoder = new TextEncoder();
    if (encoder.encode(svg).length <= maxBytes) return svg.trim() ? svg : null;
    // A series can still fit without the axis and legend text. Avoid a second
    // layout for plots whose marks alone are likely to exceed the budget.
    if ('type' in spec || svg.length > maxBytes * 2) return null;
    const compact = renderStaticSVG(withoutDecoration(spec, true), options);
    return compact.trim() && encoder.encode(compact).length <= maxBytes ? compact : null;
  } catch (error) {
    console.warn(
      `Could not render thumbnail for ${'type' in spec ? 'table' : markOf(spec)}.`,
      error,
    );
    return null;
  }
}

/** Older libraries stored 128×80 plots and never rendered tables. */
export function needsThumbnail(meta: ChartMeta): boolean {
  if (meta.status !== 'ok' || meta.pendingData) return false;
  return meta.thumbnail === undefined
    ? meta.typeLabel === CHART_TYPE_LABELS.table
    : meta.thumbnail.includes('viewBox="0 0 128 80"');
}

/** An empty cache entry remembers a failed render so reopening won't keep reading the body. */
export function refreshedThumbnail(meta: ChartMeta, body: string): string {
  const result = readChart({ meta, body });
  if (result.status !== 'ready' || CHART_TYPE_LABELS[result.project.chartType] !== meta.typeLabel)
    return '';
  return thumbnailFor(result.project.spec) ?? '';
}
