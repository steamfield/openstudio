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
 * dispatches `operationApplied`; true when it applied, false after `report`
 * received the refusal.
 */
export function runOperation(
  _deps: CommandDeps,
  _call: OperationCall,
  _report: OperationReport,
): boolean {
  throw new Error('not implemented');
}
