/** The notice that follows a backup or an import of project files. */

import type { JSX } from 'react';
import { Notice } from '../ui';
import { type BackupFeedback, MAX_LISTED_REASONS } from './backup-notice';

/** Shows `feedback`'s summary, its next step and up to ten refused files with "and N more". */
export function BackupNotice({ feedback }: { feedback: BackupFeedback }): JSX.Element {
  const { tone, title, body, reasons, prefixNames = true } = feedback;
  const listed = reasons.slice(0, MAX_LISTED_REASONS);
  const unlisted = reasons.length - listed.length;
  return (
    <Notice tone={tone} title={title}>
      {body && <p>{body}</p>}
      {listed.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {listed.map(({ name, reason }) => (
            <li key={JSON.stringify([name, reason])}>
              {prefixNames && `${name}: `}
              {reason}
            </li>
          ))}
          {unlisted > 0 && <li className="list-none">and {unlisted} more</li>}
        </ul>
      )}
    </Notice>
  );
}
