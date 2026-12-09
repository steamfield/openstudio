/** "Show N more" under a group that shows a long list a page at a time; nothing when none is hidden. */
import type { JSX } from 'react';
import { Button } from '../../../../../ui';
import { formatCount } from './match-view';

/** Props for {@link ShowMore}. */
export interface ShowMoreProps {
  /** How many places the list does not show yet. */
  hidden: number;
  /** Shows the next page. */
  onPress(): void;
}

/** The ghost button that shows the next page of a group's places. */
export function ShowMore({ hidden, onPress }: ShowMoreProps): JSX.Element | null {
  if (hidden <= 0) return null;
  return (
    <div className="flex">
      <Button variant="ghost" onPress={onPress}>
        {`Show ${formatCount(hidden)} more`}
      </Button>
    </div>
  );
}
