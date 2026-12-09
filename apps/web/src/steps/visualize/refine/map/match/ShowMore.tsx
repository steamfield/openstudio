/** "Show N more" under a group that shows a long list a page at a time; nothing when none is hidden. */

import { groupedCount } from '@openstudio/core/geography/wording';
import type { JSX } from 'react';
import { Button } from '../../../../../ui';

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
        {`Show ${groupedCount(hidden)} more`}
      </Button>
    </div>
  );
}
