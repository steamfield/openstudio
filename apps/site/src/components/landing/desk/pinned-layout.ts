/** Calculates the compact chart's size and position in the visible viewport. */

/** The browser's visual viewport before normalizing its height for zoom. */
export type PinnedViewport = {
  height: number;
  scale: number;
  offsetLeft: number;
  offsetTop: number;
};

/** The compact drawing's height in layout pixels, with a rounded screen-height budget. */
export function pinnedChartHeight(viewport: PinnedViewport | null, fallbackHeight: number): number {
  const height = Math.round(viewport ? viewport.height * viewport.scale : fallbackHeight);
  return Math.max(120, Math.min(256, height - 200));
}

/** Positions the pin and its visibility boundary inside the visual viewport. */
export function pinnedLayout(
  viewport: PinnedViewport | null,
  fallbackHeight: number,
  inspector: { top: number; bottom: number },
  inset: number,
) {
  const chartHeight = pinnedChartHeight(viewport, fallbackHeight);
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const bottom = top + chartHeight + inset;
  return {
    chartHeight,
    transform: `translate(${left}px, ${top}px)`,
    bottom,
    shown: inspector.top <= bottom && inspector.bottom > bottom,
  };
}

/** Scrolls a covered focused control fully below the pin, allowing integral scroll positions. */
export function focusedScroll(
  layout: { shown: boolean; bottom: number },
  focused: { top: number; bottom: number },
): number {
  if (!layout.shown || focused.top >= layout.bottom) return 0;
  return Math.floor(focused.top - layout.bottom);
}

/** Places a text field eight pixels below the new pin after a keyboard height change. */
export function settledFieldScroll(layout: { bottom: number }, focused: { top: number }): number {
  return Math.round(focused.top - layout.bottom - 8);
}
