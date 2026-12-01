/** Lists successful edits as links back to their inspector controls. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { Button, classes } from '../ui';

/** Shows each change in order, marking the most recently opened change. */
export function ReplyChanges({
  changes,
  current,
  onChange,
}: {
  changes: ReplyChange[];
  current?: ReplyChange;
  onChange(change: ReplyChange): void;
}) {
  return (
    <ul aria-label="What changed" className="border-b border-line">
      {changes.map((change, index) => (
        <li
          key={`${index}:${change.operation}`}
          className={classes('border-t border-line py-1', current === change && 'type-body-strong')}
        >
          <Button variant="text" onPress={() => onChange(change)}>
            {change.label}
          </Button>
        </li>
      ))}
    </ul>
  );
}
