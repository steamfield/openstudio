import { type ReactNode, useId } from 'react';
import { ToggleButton } from 'react-aria-components';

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

const TILE_CLASSES =
  'type-caption grid min-w-0 cursor-pointer gap-2 rounded-xs border border-line ' +
  'bg-canvas p-2 text-left text-ink-2 transition-colors duration-fast ease-out pointer-coarse:min-h-control ' +
  'data-hovered:border-line-strong data-hovered:text-ink ' +
  'data-selected:border-accent data-selected:text-ink ' +
  'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent ' +
  'data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted';

/** Sizes the thumbnail's SVG to the tile's width and a fixed 56px height. */
const THUMBNAIL_CLASSES = 'block h-14 [&_svg]:size-full';

/** A chart-type tile. */
export function Tile({ name, hint, thumbnail, isSelected, onPress, disabledReason }: TileProps) {
  const reasonId = useId();
  const isDisabled = disabledReason !== undefined;
  const caption = isDisabled ? disabledReason : hint;

  return (
    <ToggleButton
      aria-label={name}
      aria-describedby={isDisabled ? reasonId : undefined}
      // A disabled button takes no hover or focus, so the native title carries the reason on hover.
      {...(isDisabled ? { title: disabledReason } : {})}
      isDisabled={isDisabled}
      isSelected={isSelected}
      onChange={() => onPress?.()}
      className={TILE_CLASSES}
    >
      <span aria-hidden="true" className={THUMBNAIL_CLASSES}>
        {thumbnail}
      </span>
      <span className="flex flex-col">
        <span className="type-label">{name}</span>
        {caption && (
          <span id={reasonId} className="text-muted">
            {caption}
          </span>
        )}
      </span>
    </ToggleButton>
  );
}
