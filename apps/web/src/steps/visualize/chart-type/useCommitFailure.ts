/** Records refusals for the chart type tab and retains their repeat recovery. */

import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import type { RepeatedObservationsError } from '@openstudio/core/composition';
import { type RepeatRetry, repeatsCause } from '@openstudio/core/operations/repeat-fixes';
import type { OperationResult } from '@openstudio/core/operations/types';
import { useState } from 'react';
import type { SupportedSpec } from '../../../editor/canvas/Preview';

interface RefusedTile {
  grid: string;
  type: GalleryTypeId;
}

/**
 * A failed attempt's message, number and repeat recovery.
 * @throws Never.
 */
export interface CommitFailure {
  /** What went wrong, from the refused operation. */
  message: string;
  /** Counts failed attempts; a new number re-announces the alert. */
  attempt: number;
  /** The initiating grid and row, since the same type may also be suggested. */
  tile?: RefusedTile;
  /** The repeated categories and attempted change, when the refusal has them. */
  repeats?: { error: RepeatedObservationsError; retry?: RepeatRetry };
}

interface RecordedFailure extends CommitFailure {
  spec: SupportedSpec;
}

/**
 * Records an edit's refusal against `spec` and clears it after a chart change or recovery.
 * Both an immediate choice and a successful recovery notify the caller through onApplied.
 * @throws {Error} When the supplied edit throws instead of returning a result.
 */
export function useCommitFailure(
  spec: SupportedSpec,
  onApplied?: () => void,
): {
  failure: CommitFailure | null;
  attempt(edit: () => OperationResult, retry?: RepeatRetry, tile?: RefusedTile): void;
  clear(): void;
  applied(): void;
} {
  const [recorded, setRecorded] = useState<RecordedFailure | null>(null);
  if (recorded && recorded.spec !== spec) setRecorded(null);

  function applied() {
    setRecorded(null);
    onApplied?.();
  }

  const attempt = (edit: () => OperationResult, retry?: RepeatRetry, tile?: RefusedTile) => {
    const result = edit();
    if (result.ok) return applied();
    const { message } = result;
    const error = repeatsCause(result.cause);
    setRecorded((previous) => ({
      message,
      tile,
      spec,
      attempt: (previous?.attempt ?? 0) + 1,
      ...(error && { repeats: { error, ...(retry && { retry }) } }),
    }));
  };

  return {
    failure: recorded?.spec === spec ? recorded : null,
    attempt,
    applied,
    clear: () => setRecorded(null),
  };
}
