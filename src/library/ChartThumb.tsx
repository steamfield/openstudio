/** Renders a chart row's generated SVG thumbnail or its chart-type sketch fallback. */

import type { JSX } from 'react';
import type { ChartMeta } from '../store/types';

/** Props for {@link ChartThumb}. */
export interface ChartThumbProps {
  /** Metadata for the chart whose thumbnail or type drawing is rendered. */
  meta: ChartMeta;
}

/** Shows the stored SVG thumbnail as an empty-alt image, or falls back to the chart-type drawing. */
export function ChartThumb(_props: ChartThumbProps): JSX.Element | null {
  return null;
}
