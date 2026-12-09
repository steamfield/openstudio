/** Renders a chart row's generated SVG thumbnail or its chart-type sketch fallback. */

import { CHART_TYPE_LABELS } from '@openstudio/core/chart-type';
import type { ChartMeta } from '@openstudio/library/types';
import type { JSX } from 'react';
import { ChartThumbnail, type ThumbnailKind } from '../shared/ChartThumbnail';

function sketchFor(typeLabel: string): ThumbnailKind {
  const kind = Object.entries(CHART_TYPE_LABELS).find(([, label]) => label === typeLabel)?.[0];
  switch (kind) {
    case 'stacked-bar':
    case 'grouped-bar':
    case 'split-bars':
    case 'column':
    case 'stacked-column':
    case 'grouped-column':
    case 'stacked-area':
    case 'dot':
    case 'pie':
    case 'donut':
    case 'election-donut':
    case 'bar':
    case 'line':
    case 'area':
    case 'point':
    case 'lollipop':
    case 'range':
    case 'histogram':
    case 'table':
    case 'map':
    case 'choropleth':
    case 'symbolMap':
      return kind;
    default:
      return 'arc';
  }
}

/** Encodes generated SVG for use as an image source. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Props for {@link ChartThumb}. */
export interface ChartThumbProps {
  /** Metadata for the chart whose thumbnail or type drawing is rendered. */
  meta: ChartMeta;
}

/** Shows the stored SVG thumbnail as an empty-alt image, or falls back to the chart-type drawing. */
export function ChartThumb({ meta }: ChartThumbProps): JSX.Element {
  if (meta.thumbnail?.trim().startsWith('<svg')) {
    return (
      <img
        src={svgDataUrl(meta.thumbnail)}
        alt=""
        className="block h-full min-h-0 w-full min-w-0 object-contain"
      />
    );
  }
  return <ChartThumbnail kind={sketchFor(meta.typeLabel)} colored />;
}
