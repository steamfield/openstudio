/** Generates compact SVG thumbnails for charts stored in the library. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';

const THUMBNAIL_WIDTH = 128;
const THUMBNAIL_HEIGHT = 80;
const THUMBNAIL_PRECISION = 1;
const MAX_THUMBNAIL_BYTES = 16 * 1024;
// Measured with OpenChart 9.2.2 at 128x80, precision 1: a point chart grows about 218 bytes a
// row and passes 16 KB near 71 rows; a five-series line chart shaped like the revenue sample
// passes it between 1,950 and 2,000 rows. Above this cap no common chart fits, and rendering
// 20,000 rows takes 70 to 150 ms on every save.
const MAX_THUMBNAIL_ROWS = 2000;

// renderStaticSVG writes resolved defaults into the spec it is given (OpenChart 9.2.2 adds
// `encoding.y.scale.zero`), so the render gets its own copy. Behind the row cap, copying
// 2,000 rows takes about 1.5 ms. The series summary is chrome too: since OpenChart 9.14.1 a
// chart whose end labels do not fit lists its series under the plot instead (its issue 182), and with
// `chromeLayout: 'grow'` that list makes a 128x80 line chart 193 px tall.
// An authored size wins over renderStaticSVG's size, so a saved height would
// draw a 128x1100 thumbnail; the thumbnail always takes its own box.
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
  // Sparkline layout gives the plot the full box even for multiple series.
  clean.display = 'sparkline';
  clean.labels = false;
  clean.endpointLabels = false;
  clean.legend = { show: false };
  // Tick labels and keys can take up almost the entire plot at library row sizes.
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
 * Renders an SVG thumbnail of a chart without chrome (its series summary included), annotations
 * or animation, at 128x80
 * (the stored library size) unless `size` asks for another. The 16 KB cap scales with the
 * area. Returns null for tables and maps (a map does not fit in 16 KB at a size that draws
 * its shapes), for charts over 2,000 rows without rendering them, for renders over the cap,
 * and for specs that throw during render, which are logged with the chart's mark.
 */
export function thumbnailFor(
  spec: SupportedSpec,
  size: ThumbnailSize = { width: THUMBNAIL_WIDTH, height: THUMBNAIL_HEIGHT },
): string | null {
  const chart = chartOf(spec);
  if (!chart || chart.data.length > MAX_THUMBNAIL_ROWS) return null;
  try {
    const svg = renderStaticSVG(withoutDecoration(chart, size.width <= THUMBNAIL_WIDTH), {
      width: size.width,
      height: size.height,
      precision: THUMBNAIL_PRECISION,
      watermark: false,
    });
    const maxBytes =
      MAX_THUMBNAIL_BYTES *
      Math.max(1, (size.width * size.height) / (THUMBNAIL_WIDTH * THUMBNAIL_HEIGHT));
    if (!svg.trim() || new TextEncoder().encode(svg).length > maxBytes) return null;
    return svg;
  } catch (error) {
    console.warn(`Could not render thumbnail for ${markOf(chart)}.`, error);
    return null;
  }
}
