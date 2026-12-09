/**
 * Reads the colors a choropleth in the preview is drawn with: each region's fill by its name, and
 * the legend's colors from lowest to highest. Fills are the ones OpenChart settles on (the `fill`
 * each region path is given), written as `rgb(r, g, b)` so hex and rgb spellings compare equal.
 */
import { expect } from 'vitest';
import { preview, type Studio } from './visualize-step';

/**
 * `color` as `rgb(r, g, b)`, whether it was written in hex or rgb. The no-data pattern reads as
 * `no data`, since OpenChart numbers its pattern anew each time it draws.
 */
export function rgbOf(color: string): string {
  if (/^url\(#oc-pattern-\d+\)$/.test(color.trim())) return 'no data';
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim());
  if (hex) {
    const [r, g, b] = hex.slice(1).map((part) => Number.parseInt(part, 16));
    return `rgb(${r}, ${g}, ${b})`;
  }
  return color.replace(/\s+/g, '').replace(/,/g, ', ');
}

/** The preview's map image, its accessible name starting "Map showing". */
function mapImage(studio: Studio) {
  return preview(studio).getByRole('img', { name: /^Map showing / });
}

/** Each named region's fill, by region name, once the map is drawn. */
export async function regionFills(studio: Studio): Promise<Map<string, string>> {
  await expect.element(mapImage(studio)).toBeVisible();
  const paths = preview(studio).element().querySelectorAll('path[data-feature-name]');
  return new Map(
    [...paths].map((path) => [
      path.getAttribute('data-feature-name') ?? '',
      rgbOf(path.getAttribute('fill') ?? ''),
    ]),
  );
}

/**
 * The legend's colors from its low end to its high end: one per step of a stepped scale, or the
 * stops of a continuous ramp.
 */
export async function legendColors(studio: Studio): Promise<string[]> {
  const legend = preview(studio).getByRole('img', { name: /^Color scale from / });
  await expect.element(legend).toBeVisible();
  const root = legend.element();
  const swatches = [...root.querySelectorAll('rect[fill^="#"], rect[fill^="rgb"]')];
  if (swatches.length > 0) return swatches.map((rect) => rgbOf(rect.getAttribute('fill') ?? ''));
  const gradient = /url\(#([^)]+)\)/.exec(
    root.querySelector('rect[fill^="url"]')?.getAttribute('fill') ?? '',
  )?.[1];
  const stops = gradient
    ? (root.closest('svg') ?? root).querySelectorAll(`[id="${gradient}"] stop`)
    : [];
  return [...stops].map((stop) => rgbOf(stop.getAttribute('stop-color') ?? ''));
}
