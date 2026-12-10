/** Lists successful edits as links back to their inspector controls. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { Button } from 'react-aria-components';

/** Shows each change in order, marking the most recently opened change. */
export function ReplyChanges({
  changes,
  currentIndex,
  staleIndex,
  onChange,
}: {
  changes: ReplyChange[];
  currentIndex?: number;
  staleIndex?: number;
  onChange(index: number, change: ReplyChange): void;
}) {
  return (
    <ul aria-label="What changed" className="border-b border-line">
      {changes.map((change, index) => (
        <li key={`${index}:${change.operation}`} className="border-t border-line py-1">
          <fieldset aria-label={change.label}>
            <Button
              className="type-body min-h-control w-full cursor-pointer whitespace-normal wrap-anywhere bg-transparent text-left text-muted transition-chrome data-hovered:text-ink data-focus-visible:focus-ring aria-[current=true]:type-body-strong aria-[current=true]:text-ink"
              aria-current={currentIndex === index ? 'true' : undefined}
              onPress={() => onChange(index, change)}
            >
              {change.label}
            </Button>
            {staleIndex === index && (
              <p className="type-caption text-muted">That part of the chart is gone.</p>
            )}
          </fieldset>
        </li>
      ))}
    </ul>
  );
}
