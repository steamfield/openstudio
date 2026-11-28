import { type ReactNode, useId } from 'react';
import { Button, ToggleButton } from 'react-aria-components';

/**
 * Tile: a chart-type tile with a `line` edge, a monochrome thumbnail and a
 * name. With `isSelected` set it is React Aria's ToggleButton, and the selected
 * tile has an `accent` edge and `aria-pressed="true"`. Without it the tile is a
 * one-shot action, a plain Button with no `aria-pressed`, such as a suggestion.
 */

/** Props for {@link Tile}. */
export interface TileProps {
  /** The chart type's name; the tile's accessible name. */
  name: string;
  /** A short muted line under the name, such as "Suggested". Ignored while disabled. */
  hint?: string;
  /** The monochrome thumbnail, an SVG drawn in `currentColor` and the line tokens. */
  thumbnail: ReactNode;
  /**
   * Whether this is the current chart type. Omit it for a tile that acts once
   * rather than choosing a state; that tile reads as a plain press button.
   */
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
  const shared = {
    'aria-label': name,
    'aria-describedby': isDisabled ? reasonId : undefined,
    // A disabled button takes no hover or focus, so the native title carries the reason on hover.
    ...(isDisabled ? { title: disabledReason } : {}),
    isDisabled,
    className: TILE_CLASSES,
  };
  const content = (
    <>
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
    </>
  );

  if (isSelected === undefined)
    return (
      <Button {...shared} onPress={onPress}>
        {content}
      </Button>
    );
  return (
    <ToggleButton {...shared} isSelected={isSelected} onChange={() => onPress?.()}>
      {content}
    </ToggleButton>
  );
}
