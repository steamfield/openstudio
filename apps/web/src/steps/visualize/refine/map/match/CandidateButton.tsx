/**
 * A region a place may mean, as a "Use {region}" button with the region's meta at its end (the
 * state and code that tell same-named counties apart, and "has a row" when another row already
 * matches it). An ambiguous place's candidates, its row's only controls, are full width; a
 * not-matched place's near matches are sized to their words, above its region list.
 */
import type { JSX } from 'react';
import { Button, classes } from '../../../../../ui';

/** Props for {@link CandidateButton}. */
export interface CandidateButtonProps {
  /** The region's name as the report shows it. */
  name: string;
  /** What tells the region apart, at the button's end: "MD · 24510", "has a row". */
  meta?: string;
  /** Whether the button fills its row, as an ambiguous place's candidates do. */
  fullWidth?: boolean;
  /** "Loading {set}" while this press waits for the map's boundaries; the button is disabled. */
  pending?: string;
  /** Disables the button while another press from its row waits. */
  isDisabled?: boolean;
  /** Runs `map.assignRegion` for the place and this region. */
  onPress(): void;
}

/** "Use Baltimore city", with its meta at the end when given. */
export function CandidateButton({
  name,
  meta,
  fullWidth = false,
  pending,
  isDisabled = false,
  onPress,
}: CandidateButtonProps): JSX.Element {
  return (
    <Button onPress={onPress} isDisabled={isDisabled || pending !== undefined}>
      <span className={classes('flex items-baseline gap-2', fullWidth && 'w-full')}>
        <span className="min-w-0 truncate">{pending ?? `Use ${name}`}</span>
        {meta !== undefined && pending === undefined && (
          <span className={classes('type-data text-muted', fullWidth && 'ml-auto')}>{meta}</span>
        )}
      </span>
    </Button>
  );
}
