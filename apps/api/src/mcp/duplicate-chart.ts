/**
 * The duplicate_chart tool: copies one pinned revision of a chart under a fresh id, optionally with
 * a checked batch applied to the copy alone, and reports both charts without echoing private data.
 */
import type { CallToolResult } from '@modelcontextprotocol/server';
import { formatRef } from '@openstudio/core/chart-ref';
import {
  readBoolean,
  readNumber,
  readObject,
  readOptional,
  readString,
} from '@openstudio/core/operations/define';
import { type OperationCall, OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { isChartId } from '@openstudio/library/chart-id';
import { StaleWriteError } from '@openstudio/library/errors';
import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import { stdSerializers } from 'pino';
import { type AppliedChange, applyCalls, readCalls } from './change-tools';
import { readInspection, saveChart } from './chart-target';
import { fileSavedChart, resolveDestination } from './project-filing';
import { chartLinkLine, operationFailure, textResult, thrownFailure, writeResult } from './results';
import type { ToolContext } from './run';

/** The refusal when the fresh id is already taken, which can only be another write's chart. */
const ID_TAKEN =
  'The new chart ID was already in use, so no copy was saved. Call list_charts to see whether a copy already exists before duplicating again.';

/** What follows a saved copy whose report failed, so the caller still learns its id. */
const REPORT_FAILED =
  'The copy was saved, but its report could not be produced. The server log has the details.';

/**
 * The pinned source and the batch for its copy, read from the arguments.
 * @throws {OperationInputError} When the id, revision, image or batch has the wrong shape.
 */
function duplicateInput(input: unknown) {
  const value = readObject(input, []);
  const id = readString(value, 'id');
  const revision = readNumber(value, 'revision');
  if (!Number.isSafeInteger(revision) || revision < 1)
    throw new OperationInputError('“revision” must be a positive safe integer.');
  const image = readOptional(value, 'image', readBoolean);
  const project = readOptional(value, 'project', readString);
  const calls = value.operations === undefined ? [] : readCalls(value.operations);
  return { id, revision, image, project, calls };
}

/**
 * Save `project` as a new chart, announcing the batch that made it when there was one.
 * @returns Undefined when the fresh id was already taken and nothing was saved.
 * @throws Whatever the store throws for a failed write other than a taken id.
 */
async function saveCopy(
  context: ToolContext,
  project: StudioProject,
  changes: readonly AppliedChange[],
): Promise<ChartMeta | undefined> {
  const id = context.newId();
  if (!isChartId(id)) throw new Error('The chart id generator returned an invalid id.');
  const origin = {
    by: context.clientName,
    changes: changes.map(({ operation, label, ref }) => ({
      operation,
      label,
      ...(ref ? { ref: formatRef(ref) } : {}),
    })),
  };
  try {
    return await saveChart(context, id, project, {
      expectedRevision: null,
      ...(changes.length ? { origin } : {}),
    });
  } catch (error) {
    if (!(error instanceof StaleWriteError)) throw error;
  }
}

/** The receipt lines that identify the source, naming only the operations' kinds. */
function sourceLines(
  context: ToolContext,
  source: { id: string; revision: number },
  calls: readonly OperationCall[],
): string[] {
  return [
    `Duplicated chart ${source.id} at revision ${source.revision}. The source was not changed, and later edits to it are not in the copy.`,
    ...(calls.length
      ? [`Applied to the copy only: ${calls.map((call) => call.name).join(', ')}.`]
      : []),
    `Source chart: ${source.id}`,
    `Source revision: ${source.revision}`,
    chartLinkLine(context.origin, source.id, 'Source editor'),
  ];
}

/**
 * Copy one pinned revision of a chart under a fresh id. The source is read once, so a later edit
 * to it cannot reach the copy; the store cannot compare the source while inserting the copy, so
 * the receipt names the revision copied. Labels and notices can quote hidden values, so the
 * receipt names only the operations, and a saved copy is always named even when its report fails.
 */
export async function duplicateChart(
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  let receipt: { lines: string[]; saved: ChartMeta } | undefined;
  try {
    const { id, revision, image, project, calls } = duplicateInput(input);
    if (!Array.isArray(calls)) return operationFailure(calls, context.logger);
    const source = await readInspection(context, { id, revision });
    const original = source.record.meta.projectId;
    let destination: LibraryProject | undefined;
    if (project !== undefined) destination = await resolveDestination(context, project);
    else if (original)
      destination = (await context.store.projects.list()).find(
        (group) => group.id === original && !group.archived,
      );
    const applied = await applyCalls(source.project, calls, context);
    if (!applied.ok) return operationFailure(applied.failure, context.logger, applied.call);
    const saved = await saveCopy(context, applied.project, applied.changes);
    if (!saved) return { ...textResult(ID_TAKEN), isError: true };
    const lines = sourceLines(context, source, calls);
    if (destination) lines.push(await fileSavedChart(context, saved.id, destination));
    receipt = { lines, saved };
    return await writeResult(context, {
      id: saved.id,
      revision: saved.revision,
      labels: receipt.lines,
      project: applied.project,
      image,
    });
  } catch (error) {
    if (!receipt) return thrownFailure(error, context.logger);
    context.logger.error(
      { cause: error instanceof Error ? stdSerializers.err(error) : error },
      'MCP duplicate report failed',
    );
    const { lines, saved } = receipt;
    return textResult(
      ...lines,
      `Chart: ${saved.id}`,
      `Revision: ${saved.revision}`,
      chartLinkLine(context.origin, saved.id),
      REPORT_FAILED,
    );
  }
}
