/** Mount-free operation helpers shared by metadata and live demos. */
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall, OperationContext } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';

/** What `runOperation` returns: the next project and its Undo label, or the refusal's own message. */
export type DemoResult =
  | { ok: true; project: StudioProject; label: string }
  | { ok: false; message: string };

/**
 * A fixed operation context for one island: `now` reads `clock` (the page
 * clock by default) and `newId` counts up from `seed`, so a script that adds an
 * annotation gets the same ids every time it plays.
 */
export function demoContext(seed: string, clock: () => number = Date.now): OperationContext {
  let next = 0;
  return {
    now: clock,
    newId: () => {
      next += 1;
      return `${seed}-${next}`;
    },
  };
}

/**
 * The project after `call`, with the label the editor's Undo button would
 * show, or the operation's refusal message unchanged.
 * @throws Never.
 */
export function runOperation(
  project: StudioProject,
  call: OperationCall,
  context: OperationContext,
): DemoResult {
  const result = applyOperation(project, call, context);
  return result.ok
    ? { ok: true, project: result.project, label: result.label }
    : { ok: false, message: result.message };
}
