/**
 * The press handler the map's Refine controls share: it runs an operation through
 * `runOperationWithBoundaries`, which waits for the map's boundaries when the call needs them.
 * While a press waits, its control reads "Loading {set}" and is disabled; nothing else is. A
 * press that did not apply leaves its sentence beside the control that made it until the chart
 * next changes, and a press dropped because the chart changed while the boundaries loaded asks
 * the author to press again.
 */
import { BUNDLED_GEOGRAPHY_NAMES } from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import { useCallback, useState } from 'react';
import { unloadedSetFor } from '../../../../../charts/geography';
import {
  type BoundaryRun,
  runOperationWithBoundaries,
} from '../../../../../editor/commands/run-operation';
import { useEditor } from '../../../../../editor/EditorProvider';
import { useHeldUntilChange } from '../use-held-until-change';

/** The line beside a press dropped because the chart changed while its boundaries loaded. */
export const CHART_CHANGED_LINE = 'The chart changed while the boundaries loaded. Press again.';

/** A press that did not apply: which control made it, and the sentence to show beside it. */
interface Refusal {
  control: string;
  message: string;
}

/** A press waiting for boundaries: its control, its call as text, and the words it shows. */
interface Waiting {
  call: string;
  label: string;
}

/** What {@link useMapPress} returns. */
export interface MapPress {
  /**
   * Runs `call` for the control named `control` and resolves with what it came to. A refusal,
   * boundaries that would not load or a chart that changed meanwhile leave a sentence for that
   * control; an applied press clears it.
   */
  press(control: string, call: OperationCall): Promise<BoundaryRun>;
  /** The sentence the last press of `control` left, until the chart changes, or undefined. */
  refusalFor(control: string): string | undefined;
  /**
   * "Loading {set}" while `call` from `control` waits for its boundaries, or undefined; without
   * `call`, while any press from `control` waits.
   */
  pendingFor(control: string, call?: OperationCall): string | undefined;
}

/** The sentence a press's outcome leaves beside its control, or undefined for none. */
function sentenceFor(outcome: BoundaryRun): string | undefined {
  if (outcome.status === 'refused' || outcome.status === 'not-loaded') return outcome.message;
  if (outcome.status === 'dropped' && outcome.reason === 'chart-changed') return CHART_CHANGED_LINE;
  return undefined;
}

/** Runs map operations from Refine, showing each control's wait and its last refusal. */
export function useMapPress(): MapPress {
  const { commandDeps } = useEditor();
  const refusal = useHeldUntilChange<Refusal>();
  const { hold } = refusal;
  const [waiting, setWaiting] = useState<ReadonlyMap<string, Waiting>>(new Map());
  const press = useCallback(
    async (control: string, call: OperationCall) => {
      const project = commandDeps.getState().history.present;
      hold(undefined, project);
      const set = unloadedSetFor(project, call);
      const pending = set && {
        call: JSON.stringify(call),
        label: `Loading ${BUNDLED_GEOGRAPHY_NAMES[set]}`,
      };
      if (pending) setWaiting((current) => new Map(current).set(control, pending));
      const outcome = await runOperationWithBoundaries(commandDeps, call);
      if (pending)
        setWaiting((current) => {
          const next = new Map(current);
          next.delete(control);
          return next;
        });
      const message = sentenceFor(outcome);
      if (message) hold({ control, message }, commandDeps.getState().history.present);
      return outcome;
    },
    [commandDeps, hold],
  );
  const held = refusal.value;
  const refusalFor = useCallback(
    (control: string) => (held?.control === control ? held.message : undefined),
    [held],
  );
  const pendingFor = useCallback(
    (control: string, call?: OperationCall) => {
      const entry = waiting.get(control);
      if (!entry || (call && entry.call !== JSON.stringify(call))) return undefined;
      return entry.label;
    },
    [waiting],
  );
  return { press, refusalFor, pendingFor };
}
