/** Runs editor operations and dispatches their changes and refusal notices. */

import type { ApplyOutcome } from '@openstudio/assistant/loop';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { assistantReplyLabel } from '@openstudio/core/assistant/labels';
import { formatRef } from '@openstudio/core/chart-ref';
import { attachedGeographyOf, mapDataOf } from '@openstudio/core/geography/map-data';
import { regionKeyMatch } from '@openstudio/core/geography/predicates';
import { recordOperation } from '@openstudio/core/history';
import { applyOperation, applyOperations } from '@openstudio/core/operations/apply';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { isRepeatRetry, repeatsCause } from '@openstudio/core/operations/repeat-fixes';
import { SocialLossError, socialResets } from '@openstudio/core/operations/social-guard';
import type { OperationCall, OperationResult } from '@openstudio/core/operations/types';
import { preparationProblem } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { chartColumns } from '@openstudio/core/shipped-data';
import type { SocialLayout } from '@openstudio/core/social-layout';
import { attachIfLoaded, loadedGeography } from '../../charts/geography';
import { currentFolderSettings } from '../../store/folder-settings';
import type { EditorNotice, SocialLossChange } from '../state/state';
import type { CommandDeps } from './commands';

export {
  type BoundaryRun,
  type BoundaryRunOptions,
  type DropReason,
  forgetWaitingPresses,
  loadBoundariesFor,
  loadBoundariesForAssistant,
  runOperationWithBoundaries,
} from './boundary-press';

/**
 * The editor's one writer: applies an operation to the present project and
 * either dispatches `operationApplied` with its label (and shows the
 * operation's notice, when it gave one) or reports why not.
 */

/** Where a refused operation's message goes: the notice row, or a dialog's own field. @throws From the callback. */
export type OperationReport = (
  message: string,
  result: Extract<OperationResult, { ok: false }>,
) => void;

/** One assistant reply's identity and history-recording state for grouped undo. */
export interface AssistantReply {
  /** Reply identifier; its open edit group is `'assistant:' + id`. */
  readonly id: string;
  /** True once a call in this reply has changed history; stays true across splits. */
  recorded: boolean;
}

/** Why a viewer's edit is refused: its tab never saves, so the edit would only be lost. */
const VIEWER_EDIT_REFUSED = 'This chart is open in another tab. Take over to edit here.';

const ASSISTANT_GROUP_PREFIX = 'assistant:';
const ASSISTANT_SPLIT_SUFFIX = ':split';

/**
 * The browser's clock, id source, loaded map boundaries and the folder's chart height that every
 * editor and assistant operation runs with.
 */
export const OPERATION_CONTEXT = {
  now: Date.now,
  newId: () => crypto.randomUUID(),
  geography: loadedGeography,
  /** Read per operation, so a changed settings file applies to the next chart. */
  get newChartHeight() {
    return currentFolderSettings().settings.height;
  },
};

/**
 * Runs `apply` on `project` and returns a changed map's project with its boundaries attached when
 * its set has loaded, so the attach lands in the same undo step. A set the calls need that has not
 * loaded is the operation's own refusal; `runOperationWithBoundaries` and `loadBoundariesFor`
 * load it first. The assistant's candidates apply through it too.
 * @throws Never.
 */
export function applyWithBoundaries(
  project: StudioProject,
  apply: () => OperationResult,
): OperationResult {
  const applied = apply();
  if (!applied.ok || applied.project === project) return applied;
  try {
    const attached = attachIfLoaded(applied.project);
    return attached === applied.project ? applied : { ...applied, project: attached };
  } catch (cause) {
    // Unattached is a valid state the author can keep editing; the canvas says so.
    console.error('Could not attach the map boundaries after an edit.', cause);
    return applied;
  }
}

/** The open edit group id shared by every call in one assistant reply. */
function assistantGroup(replyId: string): string {
  return `${ASSISTANT_GROUP_PREFIX}${replyId}`;
}

/** The current viewer or size-scope refusal, or null if these edits can run. */
export function editRefusal(
  deps: CommandDeps,
  calls: readonly OperationCall[],
): Extract<OperationResult, { ok: false }> | null {
  const { social, routeStep, access } = deps.getState();
  if (
    access === 'owner' &&
    routeStep === 'visualize' &&
    social.enabled &&
    social.scope === 'size' &&
    calls.some((call) => !call.name.startsWith('social.'))
  ) {
    return { ok: false, reason: 'refused', message: 'Choose Global to change the shared chart.' };
  }
  if (deps.getState().access !== 'viewer') return null;
  return { ok: false, reason: 'refused', message: VIEWER_EDIT_REFUSED };
}

/** Logs a failure that is a bug, once, naming the operations that were running. */
function logUnexpected(names: string, result: OperationResult): void {
  if (!result.ok && result.reason === 'unexpected') {
    console.error(`Operation ${names} failed`, 'cause' in result ? result.cause : undefined);
  }
}

/**
 * Record a successful edit and its consequence in the same history step.
 */
function commit(
  deps: CommandDeps,
  result: OperationResult,
  before: StudioProject,
  {
    group,
    label,
    acknowledgedNotice,
  }: { group?: string; label?: string; acknowledgedNotice?: string } = {},
): void {
  if (!result.ok || result.project === before) return;
  deps.dispatch({
    type: 'operationApplied',
    project: result.project,
    label: label ?? result.label,
    group,
    // Confirmations already showed this consequence. Assistant groups report their own.
    ...(group === undefined &&
      result.notice &&
      result.notice !== acknowledgedNotice && {
        notice: result.notice,
      }),
  });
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
  { group, acknowledgedNotice }: { group?: string; acknowledgedNotice?: string } = {},
): OperationResult {
  const refusal = editRefusal(deps, [call]);
  if (refusal) return refusal;
  const history = deps.getState().history;
  const project = history.present;
  const labelBefore =
    group !== undefined && group === history.group ? history.past.at(-1)?.project : undefined;
  const applied = applyWithBoundaries(project, () =>
    applyOperation(project, call, OPERATION_CONTEXT, labelBefore),
  );
  logUnexpected(call.name, applied);
  const result =
    call.name === 'data.replaceData' || call.name === 'data.importOpenData'
      ? withMapReplacementNotice(applied)
      : applied;
  commit(deps, result, project, { group, acknowledgedNotice });
  return result;
}

/** A refresh can reintroduce spellings the author corrected before summarizing. */
function withMapReplacementNotice(result: OperationResult): OperationResult {
  if (!result.ok || !regionKeyMatch(result.project) || preparationProblem(result.project))
    return result;
  const geography = attachedGeographyOf(result.project);
  const duplicate =
    geography &&
    mapDataOf(result.project, geography).issues.find(
      (issue) => issue.code === 'duplicate-region' || issue.code === 'several-rows-per-place',
    );
  if (geography && !duplicate) return result;
  const problem = duplicate
    ? `${duplicate.message} Review Match in Refine.`
    : 'Check matches in Refine once the boundaries load.';
  return { ...result, notice: [result.notice, problem].filter(Boolean).join(' ') };
}

/**
 * Applies one assistant tool call to the present project under the reply's edit group.
 * Labels each call against the present project, keeps the open reply entry's label when
 * extending it, sets `reply.recorded` when history changes, and moves later calls onto
 * `'assistant:' + id + ':split'` if another change closed the reply's group.
 * Returns any operation notice in the outcome instead of dispatching it to the notice row.
 * @param review - Checks the validated edit before commit. A message ends the turn without writing.
 * @throws If the supplied review callback throws.
 */
export function applyAssistantCall(
  deps: CommandDeps,
  call: OperationCall,
  reply: AssistantReply,
  review?: (project: StudioProject, label: string, notice?: string) => string | undefined,
): ApplyOutcome {
  const refusal = editRefusal(deps, [call]);
  if (refusal) return { ok: false, message: refusal.message };
  const history = deps.getState().history;
  const project = history.present;
  const applied = applyWithBoundaries(project, () =>
    applyOperation(project, call, OPERATION_CONTEXT),
  );
  logUnexpected(call.name, applied);
  if (!applied.ok) return { ok: false, message: applied.message };
  const pending = review?.(applied.project, applied.label, applied.notice);
  if (pending) return { ok: false, end: true, cause: 'review', message: pending };
  const baseGroup = assistantGroup(reply.id);
  const split = reply.recorded && history.group !== baseGroup;
  const group = split ? `${baseGroup}${ASSISTANT_SPLIT_SUFFIX}` : baseGroup;
  const existingLabel = history.group === group ? history.past.at(-1)?.label : undefined;
  const recordedLabel = existingLabel ?? assistantReplyLabel(applied.label);
  const nextHistory = recordOperation(history, applied.project, recordedLabel, group);
  if (nextHistory !== history) {
    commit(deps, applied, project, { group, label: recordedLabel });
    reply.recorded = split || nextHistory.group === baseGroup;
  }
  const ref = callRef(call, applied.project);
  return {
    ok: true,
    ...(ref ? { ref: formatRef(ref) } : {}),
    label: applied.label,
    ...(applied.notice !== undefined && { notice: applied.notice }),
  };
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
  if (!result.ok) report(result.message, result);
  return result.ok;
}

/** Splits the first sentence without breaking quoted values, decimals or abbreviations. */
export function splitNoticeMessage(message: string): { message: string; body?: string } {
  let quote: string | undefined;
  for (let index = 0; index < message.length; index++) {
    const character = message[index];
    if (quote) {
      if (character === quote) quote = undefined;
      continue;
    }
    if (character === '“') quote = '”';
    else if (character === '‘') quote = '’';
    else if (character === '"' || character === '`') quote = character;
    else if (character === "'" && (index === 0 || /\s/.test(message[index - 1]))) quote = character;
    else if (/[.!?]/.test(character) && /\s/.test(message[index + 1] ?? '')) {
      const word = message.slice(0, index).match(/[A-Za-z.]+$/)?.[0] ?? '';
      if (character === '.' && (word.includes('.') || /^[A-Z][a-z]?$/.test(word))) continue;
      const body = message.slice(index + 1).trim();
      if (body) return { message: message.slice(0, index + 1), body };
    }
  }
  return { message };
}

/** The editor's presentation of a failed operation; other callers keep the complete message. */
export function operationFailureNotice(
  result: Extract<OperationResult, { ok: false }>,
): Pick<EditorNotice, 'message' | 'body' | 'details' | 'tone' | 'actions'> {
  if (result.reason === 'invalid') {
    const [body, ...details] = result.message.split('\n');
    return {
      tone: 'warning',
      message: 'This change would break the chart',
      body,
      ...(details.length > 0 && { details }),
    };
  }
  return {
    ...splitNoticeMessage(result.message),
    tone: result.reason === 'unexpected' || result.reason === 'unknown' ? 'danger' : 'warning',
    ...(result.reason === 'unexpected' && { actions: ['downloadProject'] }),
  };
}

/** Only a recoverable edit refusal can go stale after another edit. */
export function clearsAfterEdit(
  deps: CommandDeps,
  result: Extract<OperationResult, { ok: false }>,
): boolean {
  return (
    deps.getState().access !== 'viewer' &&
    result.reason !== 'unexpected' &&
    result.reason !== 'unknown' &&
    !repeatsCause(result.cause)
  );
}

/**
 * Applies a change and offers repeat recovery only when it can retry the refused call.
 * @throws Never.
 */
export function applyWithNotice(deps: CommandDeps, call: TypedOperationCall): boolean {
  const result = applyOperationResult(deps, call);
  if (result.ok) return true;
  reportOperationFailure(deps, call, result);
  return false;
}

/** Presents a result already applied, keeping its typed cause and logging bugs only at apply time. */
export function reportOperationFailure(
  deps: CommandDeps,
  call: TypedOperationCall,
  result: Extract<OperationResult, { ok: false }>,
): void {
  const error = repeatsCause(result.cause);
  const loss = result.cause instanceof SocialLossError ? result.cause : undefined;
  const inChart =
    (call.name === 'data.deleteColumn' || call.name === 'data.setColumnHidden') &&
    chartColumns(deps.getState().history.present.spec).includes(call.input.column)
      ? { column: call.input.column }
      : undefined;
  deps.dispatch({
    type: 'noticeShown',
    ...operationFailureNotice(result),
    ...(error &&
      error.blankRows > 0 &&
      call.name === 'data.setColumnType' &&
      error.groupby[0] === call.input.column && {
        ...(error.blankRows > 1 && {
          message: `${error.blankRows} rows have blank ${call.input.type === 'date' ? 'dates' : 'values'} in ${call.input.column}.`,
        }),
        body:
          call.input.type === 'date'
            ? `Sum and Average leave ${error.blankRows === 1 ? 'the undated row' : `those ${error.blankRows} rows`} off the chart. Show a table to keep every row.`
            : error.blankRows === 1
              ? `1 row has no value in ${call.input.column}. Show a table to keep every row.`
              : `Sum and Average combine those ${error.blankRows} rows without a value. Show a table to keep them separate.`,
      }),
    ...(clearsAfterEdit(deps, result) && { refusal: inChart ?? true }),
    ...(error && isRepeatRetry(call) && { repeats: { error, retry: call } }),
    ...(loss && {
      socialLoss: { calls: [call], losses: loss.losses, project: deps.getState().history.present },
    }),
  });
}

/** Why a confirmed change is not run: the chart it was refused on is no longer current. */
const SOCIAL_LOSS_STALE = 'The chart changed since this was refused. Make the change again.';

/** The resets that clear `losses`, then `calls`, as one change labeled as the change itself. */
function clearedChange(
  project: StudioProject,
  losses: readonly SocialLayout[],
  calls: readonly OperationCall[],
): { resets: OperationCall[]; result: OperationResult } {
  const resets = socialResets(losses);
  const cleared = applyOperations(project, resets, OPERATION_CONTEXT);
  const change = cleared.ok ? applyOperations(cleared.project, calls, OPERATION_CONTEXT) : cleared;
  const result = change.ok
    ? applyOperations(project, [...resets, ...calls], OPERATION_CONTEXT, change.label)
    : change;
  return { resets, result };
}

/**
 * What `calls` would lose of the saved size adjustments on `project`, and the result of running
 * them after the resets that clear those adjustments, labeled as the change itself. No losses,
 * and the plain result, when the change is not refused for losing any.
 * @throws Never.
 */
export function withSocialResets(
  project: StudioProject,
  calls: readonly OperationCall[],
): { losses: readonly SocialLayout[]; result: OperationResult } {
  const plain = applyOperations(project, calls, OPERATION_CONTEXT);
  if (plain.ok || !(plain.cause instanceof SocialLossError)) return { losses: [], result: plain };
  const { losses } = plain.cause;
  return { losses, result: clearedChange(project, losses, calls).result };
}

/**
 * Runs a shared-chart change the author confirmed after seeing the size adjustments it removes:
 * the `social.reset` calls that clear exactly those adjustments, then the change, as one undo
 * step under the change's own label. Refused, with nothing changed, once the project
 * the change was checked on is no longer current; the batch itself rechecks the viewer and
 * size-scope rules and refuses any loss the author did not see.
 * @throws Never.
 */
export function applySocialLossConfirmed(
  deps: CommandDeps,
  { calls, acknowledgedNotice, losses, project }: SocialLossChange,
): OperationResult {
  if (deps.getState().history.present !== project)
    return { ok: false, reason: 'refused', message: SOCIAL_LOSS_STALE };
  const { resets, result } = clearedChange(project, losses, calls);
  return applyBatchResult(deps, [...resets, ...calls], {
    ...(result.ok && { label: result.label }),
    ...(acknowledgedNotice !== undefined && { acknowledgedNotice }),
  });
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
  const applied = applyBatchResult(deps, calls, { label });
  if (!applied.ok) report(applied.message, applied);
  return applied.ok;
}

/**
 * Applies `calls` as one undo step labeled `label` or the first call's label, and returns the
 * result without showing anything; a refused batch changes nothing. A bug is logged here, once.
 */
export function applyBatchResult(
  deps: CommandDeps,
  calls: readonly OperationCall[],
  { label, acknowledgedNotice }: { label?: string; acknowledgedNotice?: string } = {},
): OperationResult {
  const refusal = editRefusal(deps, calls);
  const project = deps.getState().history.present;
  const applied =
    refusal ??
    applyWithBoundaries(project, () => applyOperations(project, calls, OPERATION_CONTEXT, label));
  logUnexpected(calls.map(({ name }) => name).join(', '), applied);
  const result = calls.some((call) => call.name === 'data.importOpenData')
    ? withMapReplacementNotice(applied)
    : applied;
  commit(deps, result, project, { acknowledgedNotice });
  return result;
}
