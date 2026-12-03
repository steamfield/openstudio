/** Lists successful edits as links back to their inspector controls. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { Button } from 'react-aria-components';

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
            className="type-body min-h-control w-full cursor-pointer whitespace-normal wrap-anywhere bg-transparent text-left text-muted transition-chrome data-hovered:text-ink data-focus-visible:focus-ring aria-[current=true]:type-body-strong aria-[current=true]:text-ink"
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
