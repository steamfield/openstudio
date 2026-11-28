import type { ReactNode } from 'react';

/**
 * Tile: a chart-type tile, React Aria's ToggleButton with a `line` edge, a
 * monochrome thumbnail and a name. The selected tile has an `accent` edge and
 * `aria-pressed="true"`.
 */

/** Props for {@link Tile}. */
export interface TileProps {
  /** The chart type's name; the tile's accessible name. */
  name: string;
  /** A short muted line under the name, such as "Suggested". Ignored while disabled. */
  hint?: string;
  /** The monochrome thumbnail, an SVG drawn in `currentColor` and the line tokens. */
  thumbnail: ReactNode;
  /** Whether this is the current chart type. */
  isSelected?: boolean;
  /** Fires when the author picks the tile. */
  onPress?: () => void;
  /**
   * Disables the tile and says why, such as "Needs two value columns". The
   * reason shows in place of the hint and is the tile's accessible description.
   */
  disabledReason?: string;
}

/** A chart-type tile. */
export function Tile(_props: TileProps) {
  return <span data-stub="Tile" />;
}
