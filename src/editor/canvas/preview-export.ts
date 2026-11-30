/** The Preview's export: what a drawn chart, map or table gives for each export format. */

import type { PreviewRenderer } from './mountRenderer';

/** The formats the Preview exports. @throws Never. */
export type PreviewExportFormat = 'svg' | 'png';

/**
 * Exports what `renderer` drew in `format`. Data downloads go through `shippedData`, not the
 * preview. A map exports itself; a table gives a PNG of its first page; a chart gives SVG text or
 * a PNG.
 * @throws {Error} When a table is asked for SVG.
 */
export function exportPreview(
  renderer: PreviewRenderer,
  format: PreviewExportFormat,
): string | Promise<Blob> | Promise<string> {
  if (renderer.kind === 'table' && format === 'svg') throw new Error('Tables support PNG export.');
  if (renderer.kind === 'table') return renderer.instance.export('png', { state: 'initial' });
  if (renderer.kind === 'map') return renderer.instance.export(format);
  if (format === 'svg') return renderer.instance.export('svg');
  return renderer.instance.export('png');
}
