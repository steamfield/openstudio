import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import type { JSX } from 'react';

/**
 * Monochrome chart-type drawings for tiles, in an 88 by 56 box and drawn only in
 * `currentColor`, so a tile's text color sets them. The shapes follow the
 * ChartType mock (column, bar, line, area, dots, rows), with a world outline for
 * maps, a dumbbell for ranges and a ring for arcs.
 */

/**
 * A drawing for every gallery type, plus maps and arcs.
 * @throws Nothing.
 */
export type ThumbnailKind = GalleryTypeId | 'map' | 'arc';

/** One path, filled or stroked in `currentColor`. */
interface Shape {
  d: string;
  paint: 'fill' | 'stroke';
}

const DOTS =
  'M18 38a3 3 0 1 0 .01 0z M34 28a3 3 0 1 0 .01 0z M50 32a3 3 0 1 0 .01 0z M62 16a3 3 0 1 0 .01 0z';
const WORLD =
  'M8 18L22 15L33 22L27 31L19 27L15 39L10 35ZM42 18L50 12L60 18L72 16L86 24L79 32L64 28L56 38L44 34L38 25Z';

const SHAPES: Record<ThumbnailKind, readonly Shape[]> = {
  bar: [{ d: 'M10 10h50v8H10z M10 24h66v8H10z M10 38h34v8H10z', paint: 'fill' }],
  'stacked-bar': [
    {
      d: 'M10 10h30v8H10z M40 10h20v8H40z M10 24h40v8H10z M50 24h26v8H50z M10 38h20v8H10z M30 38h14v8H30z',
      paint: 'fill',
    },
  ],
  'grouped-bar': [
    {
      d: 'M10 8h46v5H10z M10 14h34v5H10z M10 26h60v5H10z M10 32h40v5H10z M10 44h28v5H10z',
      paint: 'fill',
    },
  ],
  'split-bars': [
    {
      d: 'M10 10h20v8H10z M46 10h26v8H46z M10 24h28v8H10z M46 24h14v8H46z M10 38h12v8H10z M46 38h30v8H46z',
      paint: 'fill',
    },
  ],
  dot: [
    {
      d: 'M30 13a3 3 0 1 0 .01 0z M56 13a3 3 0 1 0 .01 0z M20 27a3 3 0 1 0 .01 0z M64 27a3 3 0 1 0 .01 0z M38 41a3 3 0 1 0 .01 0z M50 41a3 3 0 1 0 .01 0z',
      paint: 'fill',
    },
  ],
  column: [
    {
      d: 'M12 48V26h10v22z M28 48V20h10v28z M44 48V30h10v18z M60 48V10h10v38z',
      paint: 'fill',
    },
  ],
  'stacked-column': [
    {
      d: 'M12 48V34h10v14z M12 32V24h10v8z M28 48V30h10v18z M28 28V16h10v12z M44 48V36h10v12z M44 34V28h10v6z M60 48V26h10v22z M60 24V10h10v14z',
      paint: 'fill',
    },
  ],
  'grouped-column': [
    {
      d: 'M12 48V26h6v22z M19 48V32h6v16z M36 48V18h6v30z M43 48V28h6v20z M60 48V12h6v36z M67 48V24h6v24z',
      paint: 'fill',
    },
  ],
  'stacked-area': [{ d: 'M8 48 L8 30 L26 22 L44 26 L62 10 L80 14 L80 48 Z', paint: 'fill' }],
  pie: [{ d: 'M44 8a20 20 0 1 1-17.3 10L44 28z', paint: 'fill' }],
  donut: [{ d: 'M44 8a20 20 0 1 1-17.3 10l7 4A12 12 0 1 0 44 16z', paint: 'fill' }],
  'election-donut': [{ d: 'M24 38a20 20 0 0 1 40 0h-8a12 12 0 0 0-24 0z', paint: 'fill' }],
  histogram: [
    {
      d: 'M14 48V32h12v16z M26 48V16h12v32z M38 48V22h12v26z M50 48V34h12v14z M62 48V40h12v8z',
      paint: 'fill',
    },
  ],
  line: [{ d: 'M8 42 L26 30 L44 34 L62 14 L80 20', paint: 'stroke' }],
  area: [{ d: 'M8 48 L8 38 L26 28 L44 32 L62 14 L80 20 L80 48 Z', paint: 'fill' }],
  point: [{ d: DOTS, paint: 'fill' }],
  lollipop: [
    { d: 'M10 14h46 M10 28h62 M10 42h30', paint: 'stroke' },
    { d: 'M56 10a4 4 0 1 0 .01 0z M72 24a4 4 0 1 0 .01 0z M40 38a4 4 0 1 0 .01 0z', paint: 'fill' },
  ],
  range: [
    { d: 'M24 14h40 M16 28h52 M32 42h28', paint: 'stroke' },
    {
      d: 'M24 10a4 4 0 1 0 .01 0z M64 10a4 4 0 1 0 .01 0z M16 24a4 4 0 1 0 .01 0z M68 24a4 4 0 1 0 .01 0z M32 38a4 4 0 1 0 .01 0z M60 38a4 4 0 1 0 .01 0z',
      paint: 'fill',
    },
  ],
  table: [{ d: 'M10 12h68 M10 24h68 M10 36h68 M10 48h44', paint: 'stroke' }],
  map: [{ d: WORLD, paint: 'fill' }],
  arc: [{ d: 'M44 14a14 14 0 1 0 .01 0', paint: 'stroke' }],
};

/** Ring strokes are thick so the arc reads as a donut; other strokes are 2px rules. */
function strokeWidth(kind: ThumbnailKind): number {
  return kind === 'arc' ? 8 : 2;
}

/**
 * Props for {@link ChartThumbnail}.
 * @throws Nothing.
 */
export interface ChartThumbnailProps {
  /** The chart type to draw. */
  kind: ThumbnailKind;
}

/**
 * A tile's monochrome chart-type drawing, hidden from assistive technology.
 * @throws Nothing.
 */
export function ChartThumbnail({ kind }: ChartThumbnailProps): JSX.Element {
  return (
    <svg viewBox="0 0 88 56" aria-hidden="true">
      {SHAPES[kind].map((shape) =>
        shape.paint === 'fill' ? (
          <path key={shape.d} d={shape.d} fill="currentColor" />
        ) : (
          <path
            key={shape.d}
            d={shape.d}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth(kind)}
          />
        ),
      )}
    </svg>
  );
}
