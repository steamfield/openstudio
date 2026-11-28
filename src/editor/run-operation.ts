import { applyOperation } from '../core/operations/apply';
import type { OperationCall } from '../core/operations/types';
import type { CommandDeps } from './commands';

/**
 * The editor's one writer: applies an operation to the present project and
 * either dispatches `operationApplied` with its label or reports why not.
 */

/** Where a refused operation's message goes: the notice row, or a throw a dialog shows. */
export type OperationReport = (message: string) => void;

/**
 * Applies `call` to the present project with the browser's time and ids, and
 * dispatches `operationApplied` for a new project. Returns true on success,
 * or false after `report` receives the refusal.
 * @throws {Error} When the report callback throws a refusal for a dialog.
 */
export function runOperation(
  deps: CommandDeps,
  call: OperationCall,
  report: OperationReport,
): boolean {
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
