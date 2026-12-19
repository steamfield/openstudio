/** Site-written tiles matching ui/TileGrid.tsx and shared/ChartThumbnail.tsx. */
import { createElement, useId } from 'react';
import type { GalleryTypeId } from '../../lib/studio-data';
import './editor-look.css';

type ThumbnailKind = GalleryTypeId | 'map' | 'arc';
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
  'M8 18L22 15L33 22L27 31L19 27L15 39L10 35ZM42 18L50 12L60 18L72 16L86 24L79 32L64 28L56 38L44 34L38 25Z';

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
  table: [{ d: 'M10 12h68 M10 24h68 M10 36h68 M10 48h44', paint: 'stroke' }],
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
  bar: ['fill-[var(--brand-bar)]', 'fill-[var(--brand-area)]'],
  point: ['fill-[var(--brand-point)]', 'fill-[var(--brand-arc)]'],
  arc: ['fill-[var(--brand-arc)]', 'fill-[var(--brand-point)]'],
  area: ['fill-[var(--brand-area)]', 'fill-[var(--brand-bar)]'],
};
const STROKE: Partial<Record<Family, string>> = {
  bar: 'stroke-[var(--brand-bar)]',
  arc: 'stroke-[var(--brand-arc)]',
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

function Thumbnail({ kind }: { kind: GalleryTypeId }) {
  return (
    <svg viewBox="0 0 88 56" aria-hidden="true">
      {SHAPES[kind].map((shape) => (
        <path
          key={shape.d}
          d={shape.d}
          fill={shape.paint === 'fill' ? 'currentColor' : 'none'}
          fillOpacity={shape.step && STEP_OPACITY[shape.step]}
          stroke={shape.paint === 'stroke' ? 'currentColor' : undefined}
          strokeWidth={strokeWidth(kind)}
          className={paintClass(kind, shape)}
        />
      ))}
    </svg>
  );
}
export type TypeTile = { id: GalleryTypeId; name: string; disabledReason?: string };
export type TypeGridProps = {
  label: string;
  tiles: readonly TypeTile[];
  selected: string | null;
  onSelect: (id: GalleryTypeId) => void;
  hints?: boolean;
};
/** Native interactive grid, matching the editor's GridList roles and keyboard movement. */
export function TypeGrid({ label, tiles, selected, onSelect, hints }: TypeGridProps) {
  const id = useId();
  return createElement(
    'div',
    { role: 'grid', 'aria-label': label, className: 'grid grid-cols-3 gap-2' },
    tiles.map((tile, index) => {
      const reason = tile.disabledReason;
      return createElement(
        'div',
        {
          key: tile.id,
          role: 'row',
          'aria-label': tile.name,
          'aria-selected': selected === tile.id,
          'aria-disabled': reason ? true : undefined,
          'aria-describedby': reason ? `${id}-${index}` : undefined,
          tabIndex: 0,
          className: `grid min-w-0 cursor-pointer gap-2 rounded-xs border p-2 text-left text-[11px] leading-[14px] font-medium focus-visible:outline ${selected === tile.id ? 'border-accent text-ink' : 'border-line text-ink-2'} ${reason ? 'bg-panel text-muted [&_svg]:opacity-50 [&_svg]:grayscale' : 'bg-canvas hover:border-line-strong'}`,
          onClick: () => {
            if (!reason) onSelect(tile.id);
          },
          onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
            const offsets: Record<string, number> = {
              ArrowRight: 1,
              ArrowLeft: -1,
              ArrowDown: 3,
              ArrowUp: -3,
            };
            const offset = offsets[event.key];
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? tiles.length - 1
                  : offset === undefined
                    ? null
                    : Math.max(0, Math.min(tiles.length - 1, index + offset));
            if (next !== null) {
              event.preventDefault();
              const row = event.currentTarget.parentElement?.children[next];
              if (row instanceof HTMLElement) row.focus();
            }
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              if (!reason) onSelect(tile.id);
            }
          },
        },
        createElement(
          'span',
          { role: 'gridcell', tabIndex: -1 },
          <span aria-hidden="true" className="block h-14 [&_svg]:size-full">
            <Thumbnail kind={tile.id} />
          </span>,
          <span className="block text-label leading-4 font-normal">{tile.name}</span>,
          reason || (hints && selected === tile.id) ? (
            <span id={`${id}-${index}`} aria-hidden="true" className="block text-muted">
              {reason ?? 'In use'}
            </span>
          ) : null,
        ),
      );
    }),
  );
}
