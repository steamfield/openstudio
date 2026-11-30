/** The Chart type tab's shared refusal line. */
import type { JSX } from 'react';
import { RepeatFixes } from '../../../editor/RepeatFixes';
import type { CommitFailure } from './useCommitFailure';

/**
 * The failed attempt displayed by the tab, or null when there is none.
 * @throws Never.
 */
export interface CommitAlertProps {
  failure: CommitFailure | null;
  onRefused: (message: string) => void;
  onApplied: () => void;
}

/**
 * Announces each failed attempt with its operation's sentence.
 * @throws Never.
 */
export function CommitAlert({
  failure,
  onRefused,
  onApplied,
}: CommitAlertProps): JSX.Element | null {
  if (!failure) return null;
  return (
    <div key={failure.attempt} role="alert" className="grid gap-2 px-3 pb-3">
      <p className="type-caption text-danger">{failure.message}</p>
      {failure.repeats && (
        <div className="flex flex-wrap gap-2">
          <RepeatFixes {...failure.repeats} onRefused={onRefused} onApplied={onApplied} />
        </div>
      )}
    </div>
  );
}
