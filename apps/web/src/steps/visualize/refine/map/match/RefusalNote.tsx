/** The sentence a press that did not apply leaves under its control, as a Field shows an error. */
import type { JSX } from 'react';

/** Props for {@link RefusalNote}. */
export interface RefusalNoteProps {
  /** The operation's refusal or the boundaries' load sentence, shown as is; nothing when absent. */
  message: string | undefined;
}

/** A refusal's sentence in `danger` under the control that caused it, announced when it appears. */
export function RefusalNote({ message }: RefusalNoteProps): JSX.Element | null {
  if (message === undefined) return null;
  return (
    <p role="alert" className="type-caption text-danger">
      {message}
    </p>
  );
}
