/**
 * How big the maps section draws its map. The live map's host and the stills' box take these
 * heights (MapsDemo sets them as custom properties for maps.css), so the box is the same height
 * before and after the live map draws; the build renders each still at its width and height.
 */
import type { CSSProperties } from 'react';

/** One drawing size, in CSS pixels. */
export type MapSize = { width: number; height: number };

/**
 * Below 640px, the phone still: the width of a 375px screen's column, and tall enough for the
 * title, description and source to wrap. From 640px, the wide still: the map's column at 1280px.
 */
export const MAP_SIZES: Readonly<Record<'narrow' | 'wide', MapSize>> = {
  narrow: { width: 335, height: 460 },
  wide: { width: 800, height: 600 },
};

/** The custom properties maps.css sizes the host and the stills' box from. */
export function mapHeightStyle(): CSSProperties {
  return {
    '--map-height-narrow': `${MAP_SIZES.narrow.height}px`,
    '--map-height-wide': `${MAP_SIZES.wide.height}px`,
  } as CSSProperties;
}
