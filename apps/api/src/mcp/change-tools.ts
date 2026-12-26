/** Applies chart edits and source replacements against the current revision. */

import type { CallToolResult } from '@modelcontextprotocol/server';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { type ChartRef, formatRef } from '@openstudio/core/chart-ref';
import { type ImportedData, importDelimited } from '@openstudio/core/document';
import { GeographyLoadError, ProjectFormatError } from '@openstudio/core/errors';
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
import { preparationProblem } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { replacementTargets } from '@openstudio/core/replace-source';
import {
  type ReplacementInput,
  type ReplacementReview,
  reviewReplacement,
} from '@openstudio/core/replacement-review';
import { rowIdentities } from '@openstudio/core/row-identities';
import { StaleWriteError } from '@openstudio/library/errors';
import {
  attachedInspection,
  readInspection,
  readLiveChart,
  resolveChartId,
  saveChart,
} from './chart-target';
import { importedFromColumnar, REPLACEMENT_SOURCE_MESSAGE, suppliesReplacement } from './columnar';
import { atFolderWidth } from './picture-size';
import { measuredReport } from './render';
import { agentInput, operationFailure, reportParts, textResult, writeResult } from './results';
import { rowsText } from './rows-csv';
import { operationContext, type ToolContext } from './run';

/** One applied call: its operation, label, chart reference and notice. */
export interface AppliedChange {
  operation: OperationCall['name'];
  label: string;
  ref?: ChartRef;
  notice?: string;
}

type AppliedBatch =
  | { ok: true; project: StudioProject; changes: AppliedChange[] }
  | {
      ok: false;
      /** The call's refusal, or the set it needed failing to load before it ran. */
      failure: Extract<OperationResult, { ok: false }> | GeographyLoadError;
      call: { index: number; name: string };
    };

interface ReplacementRequest {
  replacement: ReplacementInput;
  preview?: boolean;
  accept?: string[];
}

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

// A competing edit can turn an unused column into a dependency. Review each candidate
// against the exact snapshot the store will guard, including on the one unpinned retry.
async function applyReplacement(
  context: ToolContext,
  id: string,
  { project, revision }: { project: StudioProject; revision: number },
  request: ReplacementRequest,
): Promise<AppliedBatch | { feedback: CallToolResult }> {
  const input = request.replacement;
  checkMappingTargets(project, input.imported, input.mapping);
  const applied = await applyCalls(project, [{ name: 'data.replaceData', input }], context);
  if (!applied.ok) return { feedback: operationFailure(applied.failure, context.logger) };
  const candidate = preparationProblem(applied.project)
    ? applied.project
    : await context.boundaries.attachedCopy(applied.project);
  const review = reviewReplacement(
    project,
    atFolderWidth(candidate, context.folder?.settings().settings.width),
    input,
    'agent',
  );
  const feedback = replacementFeedback(id, revision, request, review);
  if (feedback) return { feedback };
  // Editor notices can name withheld fields. Send only the agent-safe notices on a write.
  return {
    ...applied,
    changes: [{ ...applied.changes[0], notice: review.notices.join('\n\n') }],
  };
}

/** Apply every call to the current chart; a race re-reads and reapplies once. */
export async function applyAndSave(
  context: ToolContext,
  id: string,
  calls: readonly OperationCall[],
  options: { revision?: number } = {},
): Promise<BatchResult> {
  return saveBatch(context, id, options, ({ project }) => applyCalls(project, calls, context));
}

/** Rebuild against the exact revision to be saved, including on the single unpinned retry. */
async function saveBatch(
  context: ToolContext,
  id: string,
  options: { revision?: number },
  build: (current: {
    project: StudioProject;
    revision: number;
  }) => Promise<AppliedBatch | { feedback: CallToolResult }>,
): Promise<BatchResult> {
  for (let attempt = 0; ; attempt++) {
    const current = await readLiveChart(context, id);
    if (options.revision !== undefined && options.revision !== current.revision)
      throw new StaleWriteError(
        `This chart is at revision ${current.revision}, not ${options.revision}. Read it again with read_chart before changing it.`,
        current.record.meta,
      );
    const applied = await build(current);
    if ('feedback' in applied || !applied.ok) return applied;
    try {
      const saved = await saveChart(context, id, applied.project, {
        expectedRevision: current.revision,
        origin: {
          by: context.clientName,
          changes: applied.changes.map(({ operation, label, ref }) => ({
            operation,
            label,
            ...(ref ? { ref: formatRef(ref) } : {}),
          })),
        },
      });
      return { ...applied, revision: saved.revision };
    } catch (error) {
      if (!(error instanceof StaleWriteError) || attempt > 0) throw error;
    }
  }
}

function writeOptions(input: unknown) {
  const revision = readOptional(input, 'revision', readNumber);
  if (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 1))
    throw new OperationInputError('“revision” must be a positive safe integer.');
  return { revision, image: readOptional(input, 'image', readBoolean) };
}

async function savedResult(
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
  const project = await attachedInspection(context, applied.project);
  const label = [
    'Preview only. No changes saved.',
    `Chart: ${current.id}`,
    `Base revision: ${current.revision}`,
    ...applied.changes.flatMap((change) => (change.notice ? [change.notice] : [])),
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
): OperationCall[] | Extract<OperationResult, { ok: false }> {
  if (!Array.isArray(operations) || operations.length === 0)
    throw new OperationInputError('“operations” must be a nonempty array of calls.');
  const tools = assistantTools();
  const calls: OperationCall[] = [];
  for (const item of operations) {
    const name = readString(item, 'name');
    const tool = tools.find((tool) => tool.operation === name);
    if (!tool)
      return {
        ok: false,
        reason: 'refused',
        message: `“${name}” is not an operation agents can use. list_operations lists them.`,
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
    if (!Array.isArray(calls)) return operationFailure(calls, context.logger);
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
    const id = resolveChartId({ id: suppliedId }, context);
    const saved = await applyAndSave(context, id, calls, options);
    return savedResult(context, id, saved, options.image);
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}

/**
 * A misspelled target would otherwise save the replacement without applying the requested repair.
 * @throws {OperationInputError} When a mapping names a field the replacement cannot feed.
 */
function checkMappingTargets(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
): void {
  const keys = Object.keys(mapping);
  if (!keys.length) return;
  const { paired, repairs } = replacementTargets(project, imported, mapping);
  const targets = new Set([...paired, ...repairs].map(([name]) => name));
  const unknown = keys.find((key) => !targets.has(key));
  if (unknown === undefined) return;
  if (rowIdentities(project).has(unknown))
    throw new OperationInputError(
      `“${agentInput(unknown)}” identifies rows and cannot be mapped. Omit it from mapping.`,
    );
  const visible = [...targets].filter((name) => !project.columns?.[name]?.hidden);
  const hint = visible.length
    ? `Choose a field to replace from ${visible.map(agentInput).join(', ')}.`
    : 'Omit mapping to use matching names.';
  throw new OperationInputError(`Unknown mapping target “${agentInput(unknown)}”. ${hint}`);
}

/** Previews and unconfirmed writes stop here. The codes identify consequences, not a row digest. */
function replacementFeedback(
  id: string,
  revision: number,
  { preview, accept = [] }: ReplacementRequest,
  { codes, lines }: ReplacementReview,
): CallToolResult | undefined {
  const accepted = new Set(accept);
  if (
    !preview &&
    accepted.size === accept.length &&
    accepted.size === codes.length &&
    codes.every((code) => accepted.has(code))
  )
    return;
  const reason = accept.length
    ? 'Confirmation does not match the current consequences.'
    : 'Review these consequences before confirming the replacement.';
  const result = textResult(
    preview ? 'Preview only. No changes saved.' : `${reason} No changes saved.`,
    `Chart: ${id}`,
    `Base revision: ${revision}`,
    ...lines,
    codes.length
      ? 'To confirm these consequences, resend the same data and choices without preview. Include these fields.'
      : 'No confirmation required. Omit accept.',
    codes.length ? JSON.stringify({ id, revision, accept: codes }) : '',
  );
  return {
    ...result,
    structuredContent: { id, revision, codes, lines },
    ...(preview ? {} : { isError: true }),
  };
}

/** Source replacement is intentionally separate from the assistant's exposed calls. */
export async function replaceData(input: unknown, context: ToolContext): Promise<CallToolResult> {
  try {
    const value = readObject(input, []);
    const options = writeOptions(value);
    const suppliedId = readOptional(value, 'id', readString);
    const preview = readOptional(value, 'preview', readBoolean);
    const accept = readOptional(value, 'accept', readStringList);
    if ((preview || accept !== undefined) && (!suppliedId || options.revision === undefined))
      throw new OperationInputError('Supply the chart id and revision from read_chart.');
    if (preview && accept !== undefined)
      throw new OperationInputError('Omit accept when previewing a replacement.');
    const id = resolveChartId({ id: suppliedId }, context);
    if (!suppliesReplacement(value)) throw new OperationInputError(REPLACEMENT_SOURCE_MESSAGE);
    const imported =
      value.columnar !== undefined
        ? importedFromColumnar(value.columnar)
        : importDelimited(
            value.csv === undefined ? rowsText(value.rows) : readString(value, 'csv'),
          );
    const explicit = readOptional(value, 'mapping', readObject) ?? {};
    const mapping = Object.fromEntries(
      Object.keys(explicit).map((field) => [field, readString(explicit, field)]),
    );
    const missing = Object.keys(explicit).filter(
      (field) => !Object.hasOwn(imported.fields, mapping[field]),
    );
    if (missing.length)
      throw new ProjectFormatError(`Map the replacement fields: ${missing.join(', ')}.`);
    const replacement = {
      imported,
      mapping,
      keepExtra: readOptional(value, 'keepExtra', readStringList),
      renameMapped: readOptional(value, 'renameMapped', readStringList),
    };
    const saved = await saveBatch(context, id, options, (current) =>
      applyReplacement(context, id, current, { replacement, preview, accept }),
    );
    return savedResult(context, id, saved, options.image);
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}
