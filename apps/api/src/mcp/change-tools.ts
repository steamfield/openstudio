/** Applies chart edits against the current revision, and saves the batches of both write tools. */

import type { CallToolResult } from '@modelcontextprotocol/server';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { assistantTools } from '@openstudio/core/assistant/tools';
import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import type { ChartPart } from '@openstudio/core/changed-parts';
import { type ChartRef, formatRef } from '@openstudio/core/chart-ref';
import { GeographyLoadError } from '@openstudio/core/errors';
import { needsGeography, withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { applyOperation } from '@openstudio/core/operations/apply';
import {
  readBoolean,
  readNumber,
  readObject,
  readOptional,
  readString,
  readStringList,
} from '@openstudio/core/operations/define';
import { geographyNeededBy } from '@openstudio/core/operations/geography-needs';
import {
  type OperationCall,
  OperationInputError,
  type OperationResult,
} from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { StaleWriteError } from '@openstudio/library/errors';
import {
  attachedInspection,
  readInspection,
  readLiveChart,
  readPersonParts,
  resolveChartId,
  saveChart,
} from './chart-target';
import {
  approveParts,
  isApproved,
  type PartApproval,
  partPreview,
  partRefusal,
  readAcceptedParts,
} from './part-approval';
import { measuredReport } from './render';
import { agentInput, operationFailure, reportParts, textResult, writeResult } from './results';
import { operationContext, type ToolContext } from './run';

/** One applied call: its operation, label, chart reference and notice. */
export interface AppliedChange {
  operation: OperationCall['name'];
  label: string;
  ref?: ChartRef;
  notice?: string;
}

/** The calls applied in memory, or the first one that couldn't be. */
export type AppliedBatch =
  | { ok: true; project: StudioProject; changes: AppliedChange[] }
  | {
      ok: false;
      /** The call's refusal, or the set it needed failing to load before it ran. */
      failure: Extract<OperationResult, { ok: false }> | GeographyLoadError;
      call: { index: number; name: string };
    };

/** A batch ready to save, with the person's parts it may change, or the reply that stops it. */
export type BuiltBatch =
  (AppliedBatch & { acceptedParts?: ChartPart[] }) | { feedback: CallToolResult };

type BatchResult =
  | (Extract<AppliedBatch, { ok: true }> & { revision: number })
  | Extract<AppliedBatch, { ok: false }>
  | { feedback: CallToolResult };

/**
 * `project` ready for `call`: the set the call needs loaded and, when the project is a map waiting
 * for that same set, attached in memory, since the match operations read the regions from the map
 * itself. `saveChart` strips them again, so nothing attached is ever written.
 * @throws {GeographyLoadError} When the set fails to load.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares on attach.
 */
async function withNeededSet(
  project: StudioProject,
  call: OperationCall,
  context: ToolContext,
): Promise<StudioProject> {
  const needed = geographyNeededBy(project, call);
  if (needed === undefined) return project;
  await context.boundaries.ensure(needed);
  return needsGeography(withoutBundledGeometry(project)) === needed
    ? context.boundaries.attachedCopy(project)
    : project;
}

/**
 * The calls applied in order to `project`, each one after the boundary set it needs has loaded;
 * stops at the first refusal or failed load, naming that call. Nothing is saved here, so either
 * leaves the chart as it was.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares on attach.
 */
export async function applyCalls(
  project: StudioProject,
  calls: readonly OperationCall[],
  context: ToolContext,
): Promise<AppliedBatch> {
  const batchContext = operationContext(context);
  const changes: AppliedChange[] = [];
  for (const [index, call] of calls.entries()) {
    try {
      project = await withNeededSet(project, call, context);
    } catch (error) {
      if (!(error instanceof GeographyLoadError)) throw error;
      return { ok: false, failure: error, call: { index, name: call.name } };
    }
    const applied = applyOperation(project, call, batchContext);
    if (!applied.ok) return { ok: false, failure: applied, call: { index, name: call.name } };
    project = applied.project;
    const ref = callRef(call, project);
    changes.push({
      operation: call.name,
      label: applied.label,
      ...(ref ? { ref } : {}),
      ...(applied.notice !== undefined ? { notice: applied.notice } : {}),
    });
  }
  return { ok: true, project, changes };
}

/** The changes as the store announces them to open editor tabs. */
export function replyChanges(changes: readonly AppliedChange[]): ReplyChange[] {
  return changes.map(({ operation, label, ref }) => ({
    operation,
    label,
    ...(ref ? { ref: formatRef(ref) } : {}),
  }));
}

/**
 * Compares a result with the version the store will guard.
 * @param accept - Part names the agent was told to accept.
 */
export async function partApproval(
  context: ToolContext,
  id: string,
  versions: { before: StudioProject; after: StudioProject },
  accept?: readonly ChartPart[],
): Promise<PartApproval> {
  return approveParts(versions, await readPersonParts(context, id), accept);
}

/** Notes on the call's log record which parts of a person's stopped a save. */
export function recordRefusedParts(context: ToolContext, { refused }: PartApproval): void {
  if (refused.length) context.call.refusedParts = refused;
}

/**
 * Apply every call to the current chart; a race re-reads, reapplies and checks once more. A part a
 * person set stops the save unless `accept` names it.
 */
export async function applyAndSave(
  context: ToolContext,
  id: string,
  calls: readonly OperationCall[],
  options: { revision?: number; accept?: readonly ChartPart[] } = {},
): Promise<BatchResult> {
  return saveBatch(context, id, options, async ({ project }) => {
    const applied = await applyCalls(project, calls, context);
    if (!applied.ok) return applied;
    const versions = { before: project, after: applied.project };
    const approval = await partApproval(context, id, versions, options.accept);
    if (isApproved(approval)) return { ...applied, acceptedParts: approval.accepted };
    recordRefusedParts(context, approval);
    return { feedback: { ...textResult(partRefusal(approval)), isError: true } };
  });
}

/** Rebuild against the exact revision to be saved, including on the single unpinned retry. */
export async function saveBatch(
  context: ToolContext,
  id: string,
  options: { revision?: number },
  build: (current: { project: StudioProject; revision: number }) => Promise<BuiltBatch>,
): Promise<BatchResult> {
  let conflict: StaleWriteError | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    const current = await readLiveChart(context, id);
    if (options.revision !== undefined && options.revision !== current.revision)
      throw new StaleWriteError(
        `This chart is at revision ${current.revision}, not ${options.revision}. Read it again with read_chart before changing it.`,
        current.record.meta,
      );
    const built = await build(current);
    if ('feedback' in built || !built.ok) return built;
    const { acceptedParts, ...applied } = built;
    try {
      const saved = await saveChart(context, id, applied.project, {
        expectedRevision: current.revision,
        origin: { by: context.clientName, changes: replyChanges(applied.changes) },
      });
      if (acceptedParts?.length) context.call.acceptedParts = acceptedParts;
      return { ...applied, revision: saved.revision };
    } catch (error) {
      if (!(error instanceof StaleWriteError)) throw error;
      conflict = error;
    }
  }
  throw new StaleWriteError(
    'The chart changed while saving. Nothing was saved. Call read_chart and check your change against the new revision.',
    conflict?.current ?? null,
    { cause: conflict },
  );
}

/**
 * The options both write tools take.
 * @throws {OperationInputError} When the revision or image choice has the wrong shape.
 */
export function writeOptions(input: unknown) {
  const revision = readOptional(input, 'revision', readNumber);
  if (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 1))
    throw new OperationInputError('“revision” must be a positive safe integer.');
  return { revision, image: readOptional(input, 'image', readBoolean) };
}

/** The reply for a finished batch: its refusal, or the saved chart's report and picture. */
export async function savedResult(
  context: ToolContext,
  id: string,
  saved: BatchResult,
  image?: boolean,
): Promise<CallToolResult> {
  if ('feedback' in saved) return saved.feedback;
  if (!saved.ok) return operationFailure(saved.failure, context.logger, saved.call);
  return await writeResult(context, {
    id,
    revision: saved.revision,
    project: saved.project,
    labels: saved.changes.map((change) => change.label),
    notes: saved.changes.flatMap((change) => (change.notice ? [change.notice] : [])),
    image,
  });
}

type Preview = (project: StudioProject) => Promise<CallToolResult>;

/** The previewed calls in a refusal: the first by name, then how many follow it. */
function previewedCalls(calls: readonly OperationCall[]): string {
  const rest = calls.length - 1;
  if (rest === 0) return calls[0].name;
  return `${calls[0].name} and ${rest} more ${rest === 1 ? 'operation' : 'operations'}`;
}

/** Resolve a proposed batch against exactly the version read by the agent. */
async function previewChanges(
  context: ToolContext,
  id: string | undefined,
  calls: OperationCall[],
  { revision, preview }: { revision?: number; preview: true | Preview },
): Promise<CallToolResult> {
  const current = await readInspection(context, {
    id,
    revision,
    preview: previewedCalls(calls),
  });
  const applied = await applyCalls(current.project, calls, context);
  if (!applied.ok) return operationFailure(applied.failure, context.logger, applied.call);
  const versions = { before: current.project, after: applied.project };
  const approval = await partApproval(context, current.id, versions);
  const project = await attachedInspection(context, applied.project);
  const label = [
    'Preview only. No changes saved.',
    `Chart: ${current.id}`,
    `Base revision: ${current.revision}`,
    ...applied.changes.flatMap((change) => (change.notice ? [change.notice] : [])),
    partPreview(approval),
  ];
  if (typeof preview === 'function') {
    const picture = await preview(project);
    if (picture.isError) return picture;
    return { ...picture, content: [...textResult(...label).content, ...picture.content] };
  }
  return textResult(
    ...label,
    ...reportParts(
      project,
      measuredReport(project, context.render, context.folder?.settings().settings.width),
    ),
  );
}

/**
 * The batch's calls, or the refusal for the first one agents cannot use.
 * @throws {OperationInputError} When the batch is not a nonempty list of named calls with inputs.
 */
export function readCalls(
  operations: unknown,
): OperationCall[] | Pick<Extract<AppliedBatch, { ok: false }>, 'failure' | 'call'> {
  if (!Array.isArray(operations) || operations.length === 0)
    throw new OperationInputError('“operations” must be a nonempty array of calls.');
  const tools = assistantTools();
  const calls: OperationCall[] = [];
  for (const [index, item] of operations.entries()) {
    const name = readString(item, 'name');
    const tool = tools.find((tool) => tool.operation === name);
    if (!tool)
      return {
        call: { index, name: agentInput(name) },
        failure: {
          ok: false,
          reason: 'refused',
          message: `“${agentInput(name)}” is not an operation agents can use. list_operations lists them.`,
        },
      };
    calls.push({ name: tool.operation, input: readObject(item, 'input') });
  }
  return calls;
}

/** Only the opt-in assistant operation set can be called through change_chart. */
export async function changeChart(
  input: unknown,
  context: ToolContext,
  preview: boolean | Preview = false,
): Promise<CallToolResult> {
  try {
    const value = readObject(input, []);
    const options = writeOptions(value);
    const calls = readCalls(value.operations);
    if (!Array.isArray(calls)) return operationFailure(calls.failure, context.logger, calls.call);
    const suppliedId = readOptional(value, 'id', readString);
    if (preview)
      return previewChanges(context, suppliedId, calls, { revision: options.revision, preview });
    if (
      calls.some((c) => c.name.startsWith('sequence.')) &&
      (!suppliedId || options.revision === undefined)
    )
      throw new OperationInputError(
        'Read the chart first and supply its id and revision for sequence changes.',
      );
    const accept = readAcceptedParts(readOptional(value, 'accept', readStringList) ?? []);
    const id = resolveChartId({ id: suppliedId }, context);
    const saved = await applyAndSave(context, id, calls, { ...options, accept });
    return savedResult(context, id, saved, options.image);
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}
