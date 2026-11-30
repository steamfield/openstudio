/** The Preview's export: what a drawn chart, map or table gives for each export format. */

import type { ChartInstance, GeoMapInstance, TableInstance } from '@opendata-ai/openchart-vanilla';

/** What the preview draws: a chart, a map or a table. */
export type PreviewKind = 'chart' | 'map' | 'table';

/** The formats the Preview exports. */
export type PreviewExportFormat = 'svg' | 'png';

/**
 * Exports what `instance` drew from `spec` in `format`. Data downloads go through `shippedData`, not
 * the preview. A map exports itself; a table gives a PNG of its first page; a chart gives SVG text or a PNG.
 * @throws {Error} When a table is asked for SVG.
 */
export function exportPreview(
  kind: PreviewKind,
  instance: ChartInstance | TableInstance | GeoMapInstance,
  format: PreviewExportFormat,
): string | Promise<Blob> | Promise<string> {
  if (kind === 'table' && format === 'svg') throw new Error('Tables support PNG export.');
  if (kind === 'table') return (instance as TableInstance).export('png', { state: 'initial' });
  if (kind === 'map') return (instance as GeoMapInstance).export(format);
  if (format === 'svg') return (instance as ChartInstance).export('svg');
  return (instance as ChartInstance).export('png');
}
