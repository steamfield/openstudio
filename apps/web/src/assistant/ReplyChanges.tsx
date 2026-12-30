/** Lists successful edits as links back to their inspector controls. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { Button } from 'react-aria-components';
import { useEditor } from '../editor/EditorProvider';
import { optionalChartRef } from '../shared/optional-chart-ref';

function DrawnLabels({ reference }: { reference: string }) {
  const { state } = useEditor();
  const ref = optionalChartRef(reference);
  if (state.routeStep !== 'visualize' || ref?.kind !== 'axis') return null;
  const count = state.drawnTicks.labels?.[ref.axis];
  if (count === undefined) return null;
  return (
    <p className="type-caption text-muted">
      {count === 1 ? '1 label shows' : `${count} labels show`} in this preview.
    </p>
  );
}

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
            {change.notice && (
              <p className="type-caption wrap-anywhere text-muted">{change.notice}</p>
            )}
            {change.ref &&
              (change.operation === 'axis.setTickCount' ||
                change.operation === 'axis.setTickStep') && <DrawnLabels reference={change.ref} />}
            {staleIndex === index && (
              <p className="type-caption text-muted">That part of the chart is gone.</p>
            )}
          </fieldset>
        </li>
      ))}
    </ul>
  );
}
