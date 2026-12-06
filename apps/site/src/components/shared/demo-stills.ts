/**
 * The sizes the refine, annotate and tables sections draw their build-time
 * stills at: a phone's chart width (a 375px screen less the page's margins)
 * and the desktop's. demo-still.css shows the narrow one below 40rem and the
 * wide one from there up. A chart's host has a fixed height at each width,
 * and the live chart draws at a height its section knows; the section sets
 * both (`chartHeightStyle`) and draws its stills at the drawn one, so the
 * still's box is as tall as the live chart that replaces it. A table sizes
 * its own height from its rows, so tables draws at the widths alone.
 */
import type { CSSProperties } from 'react';

/** Which still: the phone's or the desktop's. */
export type StillId = 'narrow' | 'wide';

/** A chart host's height in CSS pixels below 40rem (`narrow`) and from there up (`wide`). */
export type ChartHeights = Readonly<Record<StillId, number>>;

/**
 * A chart's host height, and the height OpenChart draws the chart at in that
 * host. A table's host has no height (the table sizes itself), only a drawn one.
 * A desk's optional phone height sizes its compact drawing below 40rem.
 */
export type ChartSizes = { host?: ChartHeights; drawn: ChartHeights; phone?: number };

/** One still: its `data-still` name, and the width and height it is drawn at, in CSS pixels. */
export type DemoStill = { id: StillId; width: number; height?: number };

/** The width each still is drawn at. */
export const STILL_WIDTHS: Readonly<Record<StillId, number>> = { narrow: 335, wide: 880 };

/** Both stills, narrow first, at `heights` when the section's host has them. */
export function demoStills(heights?: ChartHeights): DemoStill[] {
  return (['narrow', 'wide'] as const).map((id) => ({
    id,
    width: STILL_WIDTHS[id],
    height: heights?.[id],
  }));
}

/** The custom properties the desks size the chart host and the still's box from. */
export function chartHeightStyle({ host, drawn, phone }: ChartSizes): CSSProperties {
  return {
    ...(phone !== undefined && { '--demo-phone-height': `${phone}px` }),
    ...(host && { '--demo-host-narrow': `${host.narrow}px`, '--demo-host-wide': `${host.wide}px` }),
    '--demo-drawn-narrow': `${drawn.narrow}px`,
    '--demo-drawn-wide': `${drawn.wide}px`,
  } as CSSProperties;
}
