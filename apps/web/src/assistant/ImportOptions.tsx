/** Presents local import options and scopes removal approval to the option on screen. */
import { useRef, useState } from 'react';
import { svgDataUrl } from '../shared/svg-data-url';
import { Button, Checkbox } from '../ui';
import type { AssistantSession } from './assistant-session';
import type { DataReview, ReviewedOption } from './data-review';
import { reviewCopy } from './data-review-copy';
import { ScopeReview } from './ScopeReview';

const actions = {
  direct: 'Use this data',
  line: 'Use data and change chart',
  table: 'Use data as table',
};
const previews = { direct: 'Import preview', line: 'Line chart preview', table: 'Table preview' };

function Consequences({ option }: { option: ReviewedOption }) {
  return (
    <>
      {option.keeps.length > 0 && (
        <div>
          <h5 className="type-label-strong">Keeps</h5>
          {option.keeps.map((text, i) => (
            <p key={`${i}:${text}`}>{text}</p>
          ))}
        </div>
      )}
      {option.changes.length > 0 && (
        <div>
          <h5 className="type-label-strong">Changes</h5>
          {option.changes.map((text, i) => (
            <p key={`${i}:${text}`}>{text}</p>
          ))}
        </div>
      )}
      {option.notices.map((text, i) => (
        <p className="type-caption text-ink-2" key={`${i}:${text}`}>
          {text}
        </p>
      ))}
    </>
  );
}

/** Shows only actions backed by the reviewed operation calls. */
export function ImportOptions({
  review,
  session,
  busy,
  primary,
  draft,
  onEdit,
}: {
  review: DataReview;
  session: AssistantSession;
  busy: boolean;
  primary: boolean;
  draft?: string;
  onEdit(text?: string): void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<ReviewedOption>();
  const [approval, setApproval] = useState<ReviewedOption>();
  const blocked = review.status === 'readOnly' || review.status === 'stale';
  const changed = Boolean(draft?.trim());
  const choice =
    selected && review.options.includes(selected)
      ? selected
      : review.options.find((option) => option.route === 'direct');
  function choose(option?: ReviewedOption) {
    setApproval(undefined);
    setSelected(option);
  }
  async function accept(option: ReviewedOption) {
    if (!(await session.useProposal(option, approval === option))) {
      choose();
      heading.current?.focus();
    }
  }
  return (
    <div className="type-body flex flex-col items-start gap-2 border-t border-line pt-3 wrap-anywhere">
      <h4 tabIndex={-1} ref={heading} className="type-body-strong focus-visible:focus-ring">
        Chart fit
      </h4>
      <p aria-live="polite">{review.reason ?? 'Fits the current chart.'}</p>
      <ScopeReview review={review} onEdit={onEdit} />
      {changed && (
        <>
          <p>{reviewCopy.draft}</p>
          <Button onPress={() => session.editReview('')}>Use reviewed request</Button>
        </>
      )}
      {review.recheck && (
        <Button isDisabled={busy} onPress={() => void session.checkReview()}>
          Check again
        </Button>
      )}
      {!blocked && choice && (
        <>
          <Consequences option={choice} />
          {choice.removes && (
            <Checkbox
              label="Approve removals"
              value={approval === choice}
              onChange={(value) => setApproval(value ? choice : undefined)}
              isDisabled={busy || changed}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={primary ? 'primary' : 'secondary'}
              isDisabled={busy || changed || (choice.removes && approval !== choice)}
              onPress={() => void accept(choice)}
            >
              {actions[choice.route]}
            </Button>
            {selected && <Button onPress={() => choose()}>Cancel</Button>}
          </div>
          {choice.preview && (
            <img
              alt={previews[choice.route]}
              src={svgDataUrl(choice.preview)}
              className="block w-full object-contain"
            />
          )}
        </>
      )}
      {!blocked &&
        !choice &&
        review.options.map((option, index) => (
          <Button
            key={option.route}
            variant={primary && index === 0 ? 'primary' : 'secondary'}
            isDisabled={busy}
            onPress={() => choose(option)}
          >
            {option.route === 'line' ? 'Review as line chart' : 'Review as table'}
          </Button>
        ))}
      {(blocked || review.options.length === 0) && <Button isDisabled>Use this data</Button>}
      {review.status === 'refused' && (
        <Button
          variant={primary && !review.options.length ? 'primary' : 'secondary'}
          isDisabled={busy}
          onPress={() => onEdit()}
        >
          Edit request
        </Button>
      )}
      <Button variant="text" onPress={session.hideReview}>
        Return to current chart
      </Button>
    </div>
  );
}
