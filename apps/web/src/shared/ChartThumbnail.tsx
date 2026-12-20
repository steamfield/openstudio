import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import type { JSX } from 'react';

/**
 * Chart-type drawings for tiles, in an 88 by 56 box, drawn in `currentColor` so a tile's text
 * color sets them, or in their family's brand color when `colored`. The shapes follow the
 * ChartType mock (column, bar, line, area, dots, rows), with a world outline for
 * maps, adjoining regions in steps of one hue for choropleths, sized dots over pale regions for
 * symbol maps, a dumbbell for ranges and a ring
 * for arcs.
 */

/**
 * A drawing for every gallery type, plus maps and arcs.
 * @throws Nothing.
 */
export type ThumbnailKind = GalleryTypeId | 'map' | 'arc';

/**
 * One path, filled or stroked. `series` 2 is a chart's second series; a `guide` (a lollipop
 * stem, a range's rule) stays in `currentColor` when the drawing is colored. A `step` draws a
 * fill lighter, in the same color, for a choropleth's lower classes.
 */
interface Shape {
  d: string;
  paint: 'fill' | 'stroke';
  series?: 2;
  guide?: true;
  step?: Step;
}

/** A lighter class of one hue: the lowest or the middle step of a choropleth's scale. */
type Step = 'low' | 'middle';

const STEP_OPACITY: Record<Step, number> = { low: 0.35, middle: 0.65 };

const DOTS =
  'M18 38a3 3 0 1 0 .01 0z M34 28a3 3 0 1 0 .01 0z M50 32a3 3 0 1 0 .01 0z M62 16a3 3 0 1 0 .01 0z';
const WORLD =
  'M3 14L9 10L16 12L21 9L29 12L31 16L25 18L27 21L21 23L18 28L22 32L16 29L11 22L12 16L6 18Z ' +
  'M26 8L37 6L33 13L29 14Z M22 30L29 31L35 35L32 40L28 43L25 50L23 44L24 39L20 35Z ' +
  'M39 22L43 18L41 16L47 11L48 16L55 13L62 14L67 10L80 13L85 16L78 18L73 25L70 23L67 30L63 26L59 32L56 26L52 28L49 23L45 21Z ' +
  'M40 24L47 23L52 29L56 29L52 34L51 39L46 44L44 36L38 33L37 28Z M54 41L56 37L56 40Z ' +
  'M66 33L73 35L74 37L68 36Z M70 40L77 37L81 43L78 46L74 44L68 45Z M85 45L82 49L83 46Z';

const SHAPES: Record<ThumbnailKind, readonly Shape[]> = {
  bar: [{ d: 'M10 10h50v8H10z M10 24h66v8H10z M10 38h34v8H10z', paint: 'fill' }],
  'stacked-bar': [
    { d: 'M10 10h30v8H10z M10 24h40v8H10z M10 38h20v8H10z', paint: 'fill' },
    { d: 'M40 10h20v8H40z M50 24h26v8H50z M30 38h14v8H30z', paint: 'fill', series: 2 },
  ],
  'grouped-bar': [
    { d: 'M10 8h46v5H10z M10 26h60v5H10z M10 44h28v5H10z', paint: 'fill' },
    { d: 'M10 14h34v5H10z M10 32h40v5H10z', paint: 'fill', series: 2 },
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
    { d: 'M12 48V34h10v14z M28 48V30h10v18z M44 48V36h10v12z M60 48V26h10v22z', paint: 'fill' },
    {
      d: 'M12 32V24h10v8z M28 28V16h10v12z M44 34V28h10v6z M60 24V10h10v14z',
      paint: 'fill',
      series: 2,
    },
  ],
  'grouped-column': [
    { d: 'M12 48V26h6v22z M36 48V18h6v30z M60 48V12h6v36z', paint: 'fill' },
    { d: 'M19 48V32h6v16z M43 48V28h6v20z M67 48V24h6v24z', paint: 'fill', series: 2 },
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
    { d: 'M10 14h46 M10 28h62 M10 42h30', paint: 'stroke', guide: true },
    { d: 'M56 10a4 4 0 1 0 .01 0z M72 24a4 4 0 1 0 .01 0z M40 38a4 4 0 1 0 .01 0z', paint: 'fill' },
  ],
  range: [
    { d: 'M24 14h40 M16 28h52 M32 42h28', paint: 'stroke', guide: true },
    {
      d: 'M24 10a4 4 0 1 0 .01 0z M64 10a4 4 0 1 0 .01 0z M16 24a4 4 0 1 0 .01 0z M68 24a4 4 0 1 0 .01 0z M32 38a4 4 0 1 0 .01 0z M60 38a4 4 0 1 0 .01 0z',
      paint: 'fill',
    },
  ],
  table: [
    { d: 'M8 8H80V16H8Z', paint: 'fill', step: 'middle' },
    { d: 'M8 16H80 M8 27H80 M8 38H80 M8 49H80', paint: 'stroke', step: 'low' },
    {
      d: 'M10 21h19 M45 21h10 M69 21h9 M10 32h14 M43 32h12 M66 32h12 M10 43h22 M48 43h7 M68 43h10',
      paint: 'stroke',
    },
  ],
  map: [{ d: WORLD, paint: 'fill' }],
  choropleth: [
    { d: 'M12 12L40 10L42 28L14 30Z M46 32L72 34L68 48L44 48Z', paint: 'fill', step: 'low' },
    { d: 'M14 34L42 32L40 48L16 46Z', paint: 'fill', step: 'middle' },
    { d: 'M44 10L76 14L74 30L46 28Z', paint: 'fill' },
  ],
  symbolMap: [
    {
      d: 'M12 12L40 10L42 28L14 30Z M44 10L76 14L74 30L46 28Z M14 34L42 32L40 48L16 46Z M46 32L72 34L68 48L44 48Z',
      paint: 'fill',
      step: 'low',
    },
    {
      d: 'M28 20a5 5 0 1 0 .01 0z M60 18a3 3 0 1 0 .01 0z M30 40a3 3 0 1 0 .01 0z M58 40a4 4 0 1 0 .01 0z',
      paint: 'fill',
    },
  ],
  arc: [{ d: 'M44 14a14 14 0 1 0 .01 0', paint: 'stroke' }],
};

/**
 * The brand color of each type's mark family (DESIGN.md allows brand colors outside the chart
 * only as thumbnail data ink); tables have no data marks and stay in `currentColor`.
 */
type Family = 'bar' | 'point' | 'arc' | 'area' | 'none';

const FAMILY: Record<ThumbnailKind, Family> = {
  bar: 'bar',
  'stacked-bar': 'bar',
  'grouped-bar': 'bar',
  'split-bars': 'bar',
  column: 'bar',
  'stacked-column': 'bar',
  'grouped-column': 'bar',
  histogram: 'bar',
  line: 'bar',
  dot: 'point',
  point: 'point',
  lollipop: 'point',
  range: 'point',
  pie: 'arc',
  donut: 'arc',
  'election-donut': 'arc',
  arc: 'arc',
  area: 'area',
  'stacked-area': 'area',
  map: 'area',
  choropleth: 'area',
  symbolMap: 'point',
  table: 'none',
};

// Whole class names, so Tailwind finds them. A second series takes the paired hue: bar with area,
// point with arc. Only lines and arcs stroke their marks; other strokes are guides.
const FILL: Record<Exclude<Family, 'none'>, readonly [string, string]> = {
  bar: ['fill-brand-bar', 'fill-brand-area'],
  point: ['fill-brand-point', 'fill-brand-arc'],
  arc: ['fill-brand-arc', 'fill-brand-point'],
  area: ['fill-brand-area', 'fill-brand-bar'],
};
const STROKE: Partial<Record<Family, string>> = {
  bar: 'stroke-brand-bar',
  arc: 'stroke-brand-arc',
};

function paintClass(kind: ThumbnailKind, shape: Shape): string | undefined {
  const family = FAMILY[kind];
  if (family === 'none' || shape.guide) return undefined;
  return shape.paint === 'stroke' ? STROKE[family] : FILL[family][shape.series === 2 ? 1 : 0];
}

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
  /**
   * Paints the marks in their family's brand color instead of `currentColor`. Off where a
   * caller sets the color itself, as the library's sample tiles do.
   */
  colored?: boolean;
}

/**
 * A tile's chart-type drawing, hidden from assistive technology.
 * @throws Nothing.
 */
export function ChartThumbnail({ kind, colored = false }: ChartThumbnailProps): JSX.Element {
  return (
    <svg viewBox="0 0 88 56" aria-hidden="true">
      {SHAPES[kind].map((shape) => {
        const className = colored ? paintClass(kind, shape) : undefined;
        return shape.paint === 'fill' ? (
          <path
            key={shape.d}
            d={shape.d}
            fill="currentColor"
            fillOpacity={shape.step && STEP_OPACITY[shape.step]}
            className={className}
          />
        ) : (
          <path
            key={shape.d}
            d={shape.d}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth(kind)}
            strokeOpacity={shape.step && STEP_OPACITY[shape.step]}
            className={className}
          />
        );
      })}
    </svg>
  );
}
