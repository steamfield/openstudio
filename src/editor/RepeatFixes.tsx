/** Shared operation-backed actions for recovering repeated categories. */

import type { JSX } from 'react';
import type { RepeatedObservationsError } from '../core/composition';
import { availableRepeatFixes, type RepeatRetry } from '../core/operations/repeat-fixes';
import { Button } from '../ui';
import { useEditor } from './EditorProvider';

/**
 * Renders the available repeat fixes as one undoable batch per press.
 * @throws {Error} When a supplied callback throws.
 */
export function RepeatFixes({
  error,
  retry,
  onRefused,
  onApplied,
}: {
  error: RepeatedObservationsError;
  retry?: RepeatRetry;
  onRefused?: (message: string) => void;
  onApplied?: () => void;
}): JSX.Element {
  const commands = useEditor();
  return (
    <>
      {availableRepeatFixes(commands.state.history.present, error, retry).map((fix) => (
        <Button
          key={fix.label}
          onPress={() => {
            if (commands.applyAll(fix.calls, fix.undoLabel, onRefused)) onApplied?.();
          }}
        >
          {fix.label}
        </Button>
      ))}
    </>
  );
}
