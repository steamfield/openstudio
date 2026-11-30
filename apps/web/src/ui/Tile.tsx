/**
 * Tile: a chart-type tile with a `line` edge, a monochrome thumbnail and a
 * name. With `isSelected` set it is React Aria's ToggleButton, and the selected
 * tile has an `accent` edge and `aria-pressed="true"`. Without it the tile is a
 * one-shot action, a plain Button with no `aria-pressed`, such as a suggestion.
 */
import { type ReactNode, useId } from 'react';
import { Button, ToggleButton } from 'react-aria-components';
import { TileFace } from './TileFace';

/**
 * Props for {@link Tile}.
 * @throws Never.
 */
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

/**
 * A chart-type tile.
 * @throws Propagates errors thrown by onPress.
 */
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
    className: 'chart-type-tile',
  };
  const content = (
    <TileFace name={name} thumbnail={thumbnail} caption={caption} captionId={reasonId} />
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
