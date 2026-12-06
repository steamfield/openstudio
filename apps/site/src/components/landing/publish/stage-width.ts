/**
 * The publish stage's layout width and what follows from it: the zoom that
 * fits a preview into the column, the widest preview that needs none, and the
 * height to reserve so changing the width never moves the page. The chart lays
 * out at the preview's full width (1280 px for Desktop); CSS `zoom` changes
 * layout size too, so the zoomed frame takes its real space.
 */
import { type RefObject, useEffect, useState } from 'react';

/** The frame's border, left plus right, outside the chart's box. */
export const FRAME_BORDER_PX = 2;

/** A preview the stage can show: its layout width and the chart's height there. */
export type StageWidth = { width: number; height: number };

/**
 * The stage's layout width in CSS px (`clientWidth`, which ignores any zoom or
 * transform on its ancestors), or null until laid out.
 */
export function useStageWidth(stage: RefObject<HTMLElement | null>): number | null {
  const [available, setAvailable] = useState<number | null>(null);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    // Zero means the stage is not laid out (hidden): keep the last real width.
    const measure = () => {
      if (element.clientWidth > 0) setAvailable(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [stage]);
  return available;
}

/** The zoom that fits a `width` preview and its border into `available` px, at most 1. */
export function fitZoom(width: number, available: number | null): number {
  // Chromium keeps each border at one screen pixel even below zoom 1.
  return available === null ? 1 : Math.min(1, Math.max(0, available - FRAME_BORDER_PX) / width);
}

/** The widest of `widths` (narrowest first) that fits `available` at zoom 1, or the narrowest. */
export function widestFitting<T extends StageWidth>(widths: readonly T[], available: number): T {
  const fitting = widths.filter(({ width }) => width + FRAME_BORDER_PX <= available);
  const choice = fitting.at(-1) ?? widths[0];
  if (!choice) throw new Error('widestFitting needs at least one width.');
  return choice;
}

/** The tallest any of `widths` stands on the stage at its zoom, so the page keeps its height as the width steps. */
export function reservedHeight(widths: readonly StageWidth[], available: number | null): number {
  return Math.max(
    ...widths.map(({ width, height }) => height * fitZoom(width, available) + FRAME_BORDER_PX),
  );
}
