import { useState } from 'react';
import type { OperationResult } from '../../../core/operations/types';
import type { SupportedSpec } from '../../../editor/canvas/Preview';

/**
 * The error a failed re-composition shows. It belongs to the spec it
 * failed on, so it disappears once the chart changes by any route (a tile,
 * Undo, a suggestion, a new sample), and each attempt is numbered so the
 * alert can be re-mounted and announced even when the message repeats.
 */

/** A failed attempt's message and its number. */
export interface CommitFailure {
  /** What went wrong, from the refused operation. */
  message: string;
  /** Counts failed attempts; a new number re-announces the alert. */
  attempt: number;
}

interface RecordedFailure extends CommitFailure {
  spec: SupportedSpec;
}

/**
 * The failure to show for `spec`, or null, and `attempt`, which runs an edit
 * and records a refusal against `spec`.
 */
export function useCommitFailure(spec: SupportedSpec): {
  failure: CommitFailure | null;
  attempt(edit: () => OperationResult): void;
} {
  const [recorded, setRecorded] = useState<RecordedFailure | null>(null);

  const attempt = (edit: () => OperationResult) => {
    const result = edit();
    if (result.ok) return;
    const { message } = result;
    setRecorded((previous) => ({ message, spec, attempt: (previous?.attempt ?? 0) + 1 }));
  };

  return { failure: recorded?.spec === spec ? recorded : null, attempt };
}
