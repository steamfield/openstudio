/**
 * The replace_data tool: puts new rows under an existing chart, after a review of what that would
 * change for readers and for the parts a person set.
 */

import type { CallToolResult } from '@modelcontextprotocol/server';
import { type ChartPart, isChartPart } from '@openstudio/core/changed-parts';
import { type ImportedData, importDelimited } from '@openstudio/core/document';
import { ProjectFormatError } from '@openstudio/core/errors';
import type { QueryOriginResult } from '@openstudio/core/opendata/query-origin';
import {
  readBoolean,
  readObject,
  readOptional,
  readString,
  readStringList,
} from '@openstudio/core/operations/define';
import { OperationInputError } from '@openstudio/core/operations/types';
import { preparationProblem } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { replacementTargets } from '@openstudio/core/replace-source';
import {
  type ReplacementInput,
  type ReplacementReview,
  reviewReplacement,
} from '@openstudio/core/replacement-review';
import { rowIdentities } from '@openstudio/core/row-identities';
import {
  applyCalls,
  type BuiltBatch,
  partApproval,
  recordRefusedParts,
  saveBatch,
  savedResult,
  writeOptions,
} from './change-tools';
import { resolveChartId } from './chart-target';
import { importedFromColumnar, REPLACEMENT_SOURCE_MESSAGE, suppliesReplacement } from './columnar';
import {
  isApproved,
  type PartApproval,
  readAcceptedParts,
  untouchedSentence,
} from './part-approval';
import { atFolderWidth } from './picture-size';
import { queryNotes, readQuery, withQuery } from './query-input';
import { agentInput, operationFailure, textResult } from './results';
import { rowsText } from './rows-csv';
import type { ToolContext } from './run';

/** What the agent confirmed: consequence codes from a review, and parts a person set. */
interface Confirmation {
  codes: string[];
  parts: ChartPart[];
}

interface ReplacementRequest {
  replacement: ReplacementInput;
  query?: QueryOriginResult;
  preview?: boolean;
  accept: Confirmation;
}

/**
 * Sorts `accept` into its two kinds. A name that is neither stays with the codes, where it fails
 * to match the review.
 * @throws {OperationInputError} When a part is listed twice.
 */
function readConfirmation(accept: readonly string[] = []): Confirmation {
  return {
    codes: accept.filter((name) => !isChartPart(name)),
    parts: readAcceptedParts(accept.filter(isChartPart)),
  };
}

// A competing edit can turn an unused column into a dependency. Review each candidate
// against the exact snapshot the store will guard, including on the one unpinned retry.
async function applyReplacement(
  context: ToolContext,
  id: string,
  { project, revision }: { project: StudioProject; revision: number },
  request: ReplacementRequest,
): Promise<BuiltBatch> {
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
  const replaced = withQuery(applied.project, request.query);
  const versions = { before: project, after: replaced };
  const approval = await partApproval(context, id, versions, request.accept.parts);
  const feedback = replacementFeedback({ id, revision }, request, review, approval);
  if (feedback) {
    if (!request.preview) recordRefusedParts(context, approval);
    return { feedback };
  }
  // Editor notices can name withheld fields. Send only the agent-safe notices on a write.
  const notice = [...review.notices, ...queryNotes(request.query)].join('\n\n');
  return {
    ok: true,
    project: replaced,
    changes: [{ ...applied.changes[0], notice }],
    acceptedParts: approval.accepted,
  };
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

/** Whether the confirmed codes are the review's codes, in any order and without repeats. */
function confirmsCodes(confirmed: readonly string[], codes: readonly string[]): boolean {
  const accepted = new Set(confirmed);
  return (
    accepted.size === confirmed.length &&
    accepted.size === codes.length &&
    codes.every((code) => accepted.has(code))
  );
}

/** What happened to the call, for the first line of a review. */
function reviewHeadline({ preview, accept }: ReplacementRequest, codes: readonly string[]): string {
  if (preview) return 'Preview only. No changes saved.';
  if (confirmsCodes(accept.codes, codes)) return 'No changes saved.';
  const reason = accept.codes.length
    ? 'Confirmation does not match the current consequences.'
    : 'Review these consequences before confirming the replacement.';
  return `${reason} No changes saved.`;
}

/** How to send the replacement again so that it saves, for the fields that follow it. */
function retryAdvice(codes: readonly string[], { personSet, retry }: PartApproval): string {
  if (!codes.length && !retry.length) return 'No confirmation required. Omit accept.';
  const resend = 'resend the same data and choices without preview. Include these fields.';
  if (!personSet)
    return `To confirm ${codes.length ? 'these consequences' : 'the replacement'}, ${resend}`;
  const alsoCodes = codes.length ? ' They also confirm the consequences above.' : '';
  return `${personSet} If they asked for this, ${resend}${alsoCodes}`;
}

/**
 * Previews and unconfirmed writes stop here. The codes identify consequences, not a row digest.
 * One reply lists every code and part still to confirm, so one more call is enough.
 */
function replacementFeedback(
  base: { id: string; revision: number },
  request: ReplacementRequest,
  { codes, lines }: ReplacementReview,
  approval: PartApproval,
): CallToolResult | undefined {
  const { preview, accept } = request;
  if (!preview && confirmsCodes(accept.codes, codes) && isApproved(approval)) return;
  const confirmation = [...codes, ...approval.retry];
  const result = textResult(
    reviewHeadline(request, codes),
    `Chart: ${base.id}`,
    `Base revision: ${base.revision}`,
    ...lines,
    untouchedSentence(approval.untouched),
    retryAdvice(codes, approval),
    confirmation.length ? JSON.stringify({ ...base, accept: confirmation }) : '',
  );
  const parts = approval.refused.length ? { parts: approval.refused } : {};
  return {
    ...result,
    structuredContent: { ...base, codes, ...parts, lines },
    ...(preview ? {} : { isError: true }),
  };
}

/**
 * The new rows and how their columns meet the chart's.
 * @throws {OperationInputError} When there isn't exactly one source, or a choice has the wrong shape.
 * @throws {ImportRefusedError} When the rows can't be imported.
 * @throws {ProjectFormatError} When a mapping names a column the rows don't have.
 */
function readReplacement(value: Record<string, unknown>): ReplacementInput {
  if (!suppliesReplacement(value)) throw new OperationInputError(REPLACEMENT_SOURCE_MESSAGE);
  const imported =
    value.columnar !== undefined
      ? importedFromColumnar(value.columnar)
      : importDelimited(value.csv === undefined ? rowsText(value.rows) : readString(value, 'csv'));
  const explicit = readOptional(value, 'mapping', readObject) ?? {};
  const mapping = Object.fromEntries(
    Object.keys(explicit).map((field) => [field, readString(explicit, field)]),
  );
  const missing = Object.keys(explicit).filter(
    (field) => !Object.hasOwn(imported.fields, mapping[field]),
  );
  if (missing.length)
    throw new ProjectFormatError(`Map the replacement fields: ${missing.join(', ')}.`);
  return {
    imported,
    mapping,
    keepExtra: readOptional(value, 'keepExtra', readStringList),
    renameMapped: readOptional(value, 'renameMapped', readStringList),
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
    const request: ReplacementRequest = {
      replacement: readReplacement(value),
      query: readQuery(value, context.now()),
      preview,
      accept: readConfirmation(accept),
    };
    const saved = await saveBatch(context, id, options, (current) =>
      applyReplacement(context, id, current, request),
    );
    return savedResult(context, id, saved, options.image);
  } catch (error) {
    if (!(error instanceof OperationInputError)) throw error;
    return operationFailure({ ok: false, reason: 'input', message: error.message }, context.logger);
  }
}
