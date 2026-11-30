/** The Chart type tab's shared refusal line. */
import type { JSX } from 'react';
import type { CommitFailure } from './useCommitFailure';

/**
 * The failed attempt displayed by the tab, or null when there is none.
 * @throws Never.
 */
export interface CommitAlertProps {
  failure: CommitFailure | null;
}

/**
 * Announces each failed attempt with its operation's sentence.
 * @throws Never.
 */
export function CommitAlert({ failure }: CommitAlertProps): JSX.Element | null {
  if (!failure) return null;
  return (
    <p key={failure.attempt} role="alert" className="type-caption px-3 pb-3 text-danger">
      {failure.message}
    </p>
  );
}
