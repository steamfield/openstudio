/** Runs editor operations and dispatches their changes and refusal notices. */

import type { NamedHistory } from '../../core/history';
import {
  applyOperation,
  applyOperations,
  UNEXPECTED_FAILURE_MESSAGE,
} from '../../core/operations/apply';
import { operations, type TypedOperationCall } from '../../core/operations/registry';
import { isRepeatRetry, repeatsCause } from '../../core/operations/repeat-fixes';
import type { OperationCall, OperationResult } from '../../core/operations/types';
import type { StudioProject } from '../../core/project';
import type { CommandDeps } from './commands';

/**
 * The editor's one writer: applies an operation to the present project and
 * either dispatches `operationApplied` with its label (and shows the
 * operation's notice, when it gave one) or reports why not.
 */

/** Where a refused operation's message goes: the notice row, or a dialog's own field. @throws From the callback. */
export type OperationReport = (message: string) => void;

/** Why a viewer's edit is refused: its tab never saves, so the edit would only be lost. */
const VIEWER_EDIT_REFUSED = 'This chart is open in another tab. Take over to edit here.';

const OPERATION_CONTEXT = { now: Date.now, newId: () => crypto.randomUUID() };

/** The refusal for an edit from a viewer tab, or null while this tab owns the chart. */
function viewerRefusal(deps: CommandDeps): OperationResult | null {
  if (deps.getState().access !== 'viewer') return null;
  return { ok: false, reason: 'refused', message: VIEWER_EDIT_REFUSED };
}

/** Logs a failure that is a bug, once, naming the operations that were running. */
function logUnexpected(names: string, result: OperationResult): void {
  if (!result.ok && result.reason === 'unexpected') {
    console.error(`Operation ${names} failed`, 'cause' in result ? result.cause : undefined);
  }
}

/** Labels a continuing live group against its original project without running the edit again. */
function labelLiveGroup(
  history: NamedHistory,
  call: OperationCall,
  applied: OperationResult,
  group?: string,
): OperationResult {
  const before =
    group !== undefined && group === history.group ? history.past.at(-1)?.project : undefined;
  if (!applied.ok || !before) return applied;
  try {
    const operation = operations[call.name];
    return {
      ...applied,
      label: operation.label(operation.parse(call.input), before, applied.project),
    };
  } catch (cause) {
    return Object.defineProperty(
      { ok: false, reason: 'unexpected', message: UNEXPECTED_FAILURE_MESSAGE },
      'cause',
      { value: cause },
    );
  }
}

/**
 * Dispatches a successful result's project when it differs from `project`, then shows its
 * notice in the notice row, which the next notice replaces and a reload clears.
 */
function commit(
  deps: CommandDeps,
  result: OperationResult,
  before: StudioProject,
  group?: string,
): void {
  if (!result.ok || result.project === before) return;
  deps.dispatch({ type: 'operationApplied', project: result.project, label: result.label, group });
  if (result.notice && group === undefined)
    deps.dispatch({ type: 'noticeShown', message: result.notice });
}

/**
 * Applies `call` to the present project with the browser's time and ids, and
 * dispatches `operationApplied` for a new project. Returns the result without
 * showing anything; a viewer's edit is a refused result. A failure that is a
 * bug is logged here, once.
 * @throws Never.
 */
export function applyOperationResult(
  deps: CommandDeps,
  call: OperationCall,
  group?: string,
): OperationResult {
  const refusal = viewerRefusal(deps);
  if (refusal) return refusal;
  const history = deps.getState().history;
  const project = history.present;
  const applied = labelLiveGroup(
    history,
    call,
    applyOperation(project, call, OPERATION_CONTEXT),
    group,
  );
  logUnexpected(call.name, applied);
  commit(deps, applied, project, group);
  return applied;
}

/**
 * Applies `call` and sends a refusal's message to `report`. Returns true on
 * success, or false after `report` receives the message.
 * @throws From the supplied report callback.
 */
export function runOperation(
  deps: CommandDeps,
  call: OperationCall,
  report: OperationReport,
): boolean {
  const result = applyOperationResult(deps, call);
  if (!result.ok) report(result.message);
  return result.ok;
}

/**
 * Applies a change and offers repeat recovery only when it can retry the refused call.
 * @throws Never.
 */
export function applyWithNotice(deps: CommandDeps, call: TypedOperationCall): boolean {
  const result = applyOperationResult(deps, call);
  if (result.ok) return true;
  const error = repeatsCause(result.cause);
  deps.dispatch({
    type: 'noticeShown',
    message: result.message,
    ...(error && isRepeatRetry(call) && { repeats: { error, retry: call } }),
  });
  return false;
}

/**
 * Applies `calls` in order and dispatches the final project as one undo step,
 * labeled `label` or, by default, the first call's label. Returns true on
 * success, or false after `report` receives the first refusal or a viewer's
 * refusal; a refused batch changes nothing.
 * @throws From the supplied report callback.
 */
export function runOperations(
  deps: CommandDeps,
  calls: readonly OperationCall[],
  report: OperationReport,
  label?: string,
): boolean {
  const refusal = viewerRefusal(deps);
  const project = deps.getState().history.present;
  const applied = refusal ?? applyOperations(project, calls, OPERATION_CONTEXT, label);
  logUnexpected(calls.map(({ name }) => name).join(', '), applied);
  commit(deps, applied, project);
  if (!applied.ok) report(applied.message);
  return applied.ok;
}
