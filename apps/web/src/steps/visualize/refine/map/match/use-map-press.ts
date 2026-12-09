/**
 * The press handler the map's Refine controls share: it runs an operation through
 * `runOperationWithBoundaries`, which waits for the map's boundaries when the call needs them, and
 * keeps the sentence of a press that did not apply beside the control that made it.
 */
import type { OperationCall } from '@openstudio/core/operations/types';
import { useCallback, useState } from 'react';
import { runOperationWithBoundaries } from '../../../../../editor/commands/run-operation';
import { useEditor } from '../../../../../editor/EditorProvider';

/** A press that did not apply: which control made it, and the sentence to show beside it. */
interface Refusal {
  control: string;
  message: string;
}

/** What {@link useMapPress} returns. */
export interface MapPress {
  /**
   * Runs `call` for the control named `control`. A refusal, or boundaries that would not load,
   * leave their sentence for that control; an applied or dropped press clears it.
   */
  press(control: string, call: OperationCall): Promise<void>;
  /** The sentence the last press of `control` left, or undefined. */
  refusalFor(control: string): string | undefined;
}

/** Runs map operations from Refine and remembers the last refusal by the control that caused it. */
export function useMapPress(): MapPress {
  const { commandDeps } = useEditor();
  const [refusal, setRefusal] = useState<Refusal | undefined>(undefined);
  const press = useCallback(
    async (control: string, call: OperationCall) => {
      setRefusal(undefined);
      const outcome = await runOperationWithBoundaries(commandDeps, call);
      if (outcome.status === 'refused' || outcome.status === 'not-loaded')
        setRefusal({ control, message: outcome.message });
    },
    [commandDeps],
  );
  const refusalFor = useCallback(
    (control: string) => (refusal?.control === control ? refusal.message : undefined),
    [refusal],
  );
  return { press, refusalFor };
}
