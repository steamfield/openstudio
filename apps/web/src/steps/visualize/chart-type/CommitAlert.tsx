/** The Chart type tab's shared refusal line. */
import type { JSX } from 'react';
import { RepeatFixes } from '../../../editor/RepeatFixes';
import type { useCommitFailure } from './useCommitFailure';

/**
 * The failed attempt displayed by the tab, or null when there is none.
 * @throws Never.
 */
export interface CommitAlertProps {
  commit: ReturnType<typeof useCommitFailure>;
  messageId?: string;
}

/**
 * Announces each failed attempt with its operation's sentence.
 * @throws Never.
 */
export function CommitAlert({ commit, messageId }: CommitAlertProps): JSX.Element | null {
  const { failure } = commit;
  if (!failure) return null;
  return (
    <div
      key={failure.attempt}
      role="alert"
      ref={revealAlert}
      className="grid min-w-0 gap-2 wrap-anywhere"
    >
      <p id={messageId} className="type-caption text-danger">
        {failure.message}
      </p>
      {failure.repeats && (
        <div className="flex flex-wrap gap-2">
          <RepeatFixes
            {...failure.repeats}
            onRefused={(message) =>
              commit.attempt(
                () => ({ ok: false, reason: 'refused', message }),
                undefined,
                failure.tile,
              )
            }
            onApplied={commit.applied}
          />
        </div>
      )}
    </div>
  );
}

/** A press at the inspector's lower edge must reveal the reason without moving keyboard focus. */
function revealAlert(element: HTMLDivElement | null) {
  element?.scrollIntoView({ block: 'nearest' });
}
