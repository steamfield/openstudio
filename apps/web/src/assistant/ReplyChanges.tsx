/** Lists successful edits as links back to their inspector controls. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { Button } from '../ui';

/** Shows each change in order, marking the most recently opened change. */
export function ReplyChanges({
  changes,
  currentIndex,
  onChange,
}: {
  changes: ReplyChange[];
  currentIndex?: number;
  onChange(index: number, change: ReplyChange): void;
}) {
  return (
    <ul aria-label="What changed" className="border-b border-line">
      {changes.map((change, index) => (
        <li key={`${index}:${change.operation}`} className="border-t border-line py-1">
          <Button
            variant="text"
            aria-current={currentIndex === index ? 'true' : undefined}
            onPress={() => onChange(index, change)}
          >
            {change.label}
          </Button>
        </li>
      ))}
    </ul>
  );
}
