import { applyOperation, applyOperations } from '../../core/operations/apply';
import type { OperationCall } from '../../core/operations/types';
import type { CommandDeps } from './commands';

/**
 * The editor's one writer: applies an operation to the present project and
 * either dispatches `operationApplied` with its label or reports why not.
 */

/** Where a refused operation's message goes: the notice row, or a throw a dialog shows. */
export type OperationReport = (message: string) => void;

/** Why a viewer's edit is refused: its tab never saves, so the edit would only be lost. */
const VIEWER_EDIT_REFUSED = 'This chart is open in another tab. Take over to edit here.';

/** Reports the refusal and returns true while another tab owns the chart. */
function refuseViewerEdit(deps: CommandDeps, report: OperationReport): boolean {
  if (deps.getState().access !== 'viewer') return false;
  report(VIEWER_EDIT_REFUSED);
  return true;
}

/**
 * Applies `call` to the present project with the browser's time and ids, and
 * dispatches `operationApplied` for a new project. Returns true on success,
 * or false after `report` receives the refusal, including a viewer's edit.
 * @throws {Error} When the report callback throws a refusal for a dialog.
 */
export function runOperation(
  deps: CommandDeps,
  call: OperationCall,
  report: OperationReport,
): boolean {
  if (refuseViewerEdit(deps, report)) return false;
  const project = deps.getState().history.present;
  const applied = applyOperation(project, call, {
    now: Date.now,
    newId: () => crypto.randomUUID(),
  });
  if (!applied.ok) {
    if ('cause' in applied) console.error(applied.cause);
    report(applied.message);
    return false;
  }
  if (applied.project !== project) {
    deps.dispatch({ type: 'operationApplied', project: applied.project, label: applied.label });
  }
  return true;
}

/**
 * Applies `calls` in order and dispatches the final project as one undo step,
 * labeled `label` or, by default, the first call's label. Returns true on
 * success, or false after `report` receives the first refusal or a viewer's
 * refusal; a refused batch changes nothing.
 */
export function runOperations(
  deps: CommandDeps,
  calls: readonly OperationCall[],
  report: OperationReport,
  label?: string,
): boolean {
  if (refuseViewerEdit(deps, report)) return false;
  const project = deps.getState().history.present;
  const applied = applyOperations(
    project,
    calls,
    {
      now: Date.now,
      newId: () => crypto.randomUUID(),
    },
    label,
  );
  if (!applied.ok) {
    if ('cause' in applied) console.error(applied.cause);
    report(applied.message);
    return false;
  }
  if (applied.project !== project) {
    deps.dispatch({ type: 'operationApplied', project: applied.project, label: applied.label });
  }
  return true;
}
