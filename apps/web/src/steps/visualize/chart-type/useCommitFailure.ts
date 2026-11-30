/** Records refusals for the chart type tab and retains their repeat recovery. */

import type { RepeatedObservationsError } from '@openstudio/core/composition';
import { type RepeatRetry, repeatsCause } from '@openstudio/core/operations/repeat-fixes';
import type { OperationResult } from '@openstudio/core/operations/types';
import { useState } from 'react';
import type { SupportedSpec } from '../../../editor/canvas/Preview';

/**
 * The error a failed re-composition shows. It belongs to the spec it
 * failed on, so it disappears once the chart changes by any route (a tile,
 * Undo, a suggestion, a new sample), and each attempt is numbered so the
 * alert can be re-mounted and announced even when the message repeats.
 */

/**
 * A failed attempt's message, number and repeat recovery.
 * @throws Never.
 */
export interface CommitFailure {
  /** What went wrong, from the refused operation. */
  message: string;
  /** Counts failed attempts; a new number re-announces the alert. */
  attempt: number;
  /** The repeated categories and attempted change, when the refusal has them. */
  repeats?: { error: RepeatedObservationsError; retry?: RepeatRetry };
}

interface RecordedFailure extends CommitFailure {
  spec: SupportedSpec;
}

/**
 * Records an edit's refusal against `spec` and clears it after a chart change or recovery.
 * @throws {Error} When the supplied edit throws instead of returning a result.
 */
export function useCommitFailure(spec: SupportedSpec): {
  failure: CommitFailure | null;
  attempt(edit: () => OperationResult, retry?: RepeatRetry): void;
  clear(): void;
} {
  const [recorded, setRecorded] = useState<RecordedFailure | null>(null);
  if (recorded && recorded.spec !== spec) setRecorded(null);

  const attempt = (edit: () => OperationResult, retry?: RepeatRetry) => {
    const result = edit();
    if (result.ok) {
      setRecorded(null);
      return;
    }
    const { message } = result;
    const error = repeatsCause(result.cause);
    setRecorded((previous) => ({
      message,
      spec,
      attempt: (previous?.attempt ?? 0) + 1,
      ...(error && { repeats: { error, ...(retry && { retry }) } }),
    }));
  };

  return {
    failure: recorded?.spec === spec ? recorded : null,
    attempt,
    clear: () => setRecorded(null),
  };
}
