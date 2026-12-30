/** Shows scope changes before the import preview and lets the author restore a fixed request. */
import { Button } from '../ui';
import { useTrendChoices } from './CohortChoice';
import { groupNoun } from './cohort';
import type { DataReview } from './data-review';

/** Local review notes and the action for filling the review composer. */
export interface ScopeReviewProps {
  review: DataReview;
  onEdit(text?: string): void;
}

function RepeatRequest({ onEdit }: Pick<ScopeReviewProps, 'onEdit'>) {
  const fixed = useTrendChoices()?.[0];
  if (!fixed?.cohort) return null;
  return (
    <Button onPress={() => onEdit(fixed.question)}>
      Request the same {groupNoun(fixed.cohort.field)} again
    </Button>
  );
}

/**
 * Shows the comparison alongside the review's existing Edit request action.
 * @throws Error outside the editor when offering a repeat request.
 */
export function ScopeReview({ review, onEdit }: ScopeReviewProps) {
  if (!review.scope?.length && !review.changedCohort) return null;
  return (
    <>
      <ul aria-label="Data scope" className="type-label flex flex-col gap-1 text-ink-2">
        {review.scope?.map((note) => (
          <li key={note.text} className={note.changed ? 'type-label-strong' : undefined}>
            {note.kind === 'measure' && !note.changed ? `Measure: ${note.text}.` : note.text}
          </li>
        ))}
      </ul>
      {review.changedCohort && review.status === 'refused' && <RepeatRequest onEdit={onEdit} />}
    </>
  );
}
