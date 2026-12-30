/** Resolves chart targets and saves revisions for the chart tools. */

import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { OperationInputError } from '@openstudio/core/operations/types';
import { requireCurrentRows } from '@openstudio/core/preparation';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { NewerProjectError } from '@openstudio/core/project-format/version';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord, PutOptions } from '@openstudio/library/types';
import { MissingChartError } from '../file-store/missing-chart';
import type { PersonParts } from '../file-store/person-parts';
import { agentInput } from './results';
import type { ToolContext } from './run';

/** The refusal when an omitted id finds no chart in a visible editor tab; a hidden tab is still open. */
export const NO_VISIBLE_EDITOR =
  'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.';

/** The model-facing description of every tool's optional chart id. */
export const CHART_ID_DESCRIPTION =
  'Use the ID from list_charts or read_chart, including for a background tab. Omit it only to target the most recently active visible editor tab. If unsure, ask before writing.';

/** The correction for a caller-supplied id that cannot name a chart file. */
export const INVALID_CHART_ID = 'Use 1 to 64 letters, digits or hyphens for the chart id.';

function takenId(id: string): string {
  return `A chart called ${id} exists. Read it with read_chart and use change_chart.`;
}

/**
 * Checks the destination before importing data, reading a source or applying operations.
 * @throws {OperationInputError} When the requested id is invalid, in use or in Trash.
 * @throws {Error} When the id generator fails or the store cannot read metadata.
 */
export async function availableChartId(context: ToolContext, requested: unknown): Promise<string> {
  const id = requested === undefined ? context.newId() : requested;
  if (typeof id !== 'string' || !isChartId(id)) {
    if (requested === undefined) throw new Error('The chart id generator returned an invalid id.');
    throw new OperationInputError(INVALID_CHART_ID);
  }
  const meta = await context.store.getMeta(id);
  if (!meta) return id;
  if (meta.deletedAt !== undefined)
    throw new OperationInputError(
      `${id} is in Trash. The author can restore it in the editor, or choose another id.`,
    );
  throw new OperationInputError(takenId(id));
}

/**
 * Saves a new chart as the agent's work, only if its id is still free. A person's later edits are
 * told apart from this save, so it names the agent even when no operation ran.
 * @param changes - The operations applied to a copy. None for data that was only imported.
 * @throws {OperationInputError} When another write claimed the id after the check.
 * @throws {Error} When the project cannot be serialized or the store cannot save it.
 */
export async function saveNewChart(
  context: ToolContext,
  id: string,
  project: StudioProject,
  changes: ReplyChange[] = [],
): Promise<ChartMeta> {
  const origin = { by: context.clientName, changes };
  try {
    return await saveChart(context, id, project, { expectedRevision: null, origin });
  } catch (cause) {
    if (!(cause instanceof StaleWriteError) || (cause.current && cause.current.id !== id))
      throw cause;
    throw new OperationInputError(
      cause instanceof MissingChartError ? cause.message : takenId(id),
      {
        cause,
      },
    );
  }
}

/** Omitted ids target the chart in the most recently visible editor tab. */
export function resolveChartId(input: { id?: string }, context: ToolContext): string {
  const id = input.id === undefined ? context.openChart() : input.id;
  if (id === null) {
    const error = new ChartNotFoundError('');
    error.message = NO_VISIBLE_EDITOR;
    throw error;
  }
  if (typeof id !== 'string' || !isChartId(id))
    throw new ChartNotFoundError(agentInput(String(id)));
  return id;
}

/** Every tool treats a soft-deleted chart as missing. */
export async function readLiveChart(
  context: ToolContext,
  id: string,
): Promise<{ project: StudioProject; revision: number; record: ChartRecord }> {
  resolveChartId({ id }, context);
  const record = await context.store.get(id);
  if (!record || record.meta.deletedAt !== undefined) throw new ChartNotFoundError(id);
  context.call.chartId = id;
  context.call.revisionBefore = record.meta.revision;
  // Parser messages may quote file contents, hidden field names or an untrusted writer label.
  try {
    return { project: parseProject(record.body), revision: record.meta.revision, record };
  } catch (error) {
    if (error instanceof NewerProjectError) {
      const version = error.writtenBy?.match(/^\d+\.\d+\.\d+$/)?.[0];
      throw new NewerProjectError(version);
    }
    if (
      error instanceof SyntaxError ||
      error instanceof ProjectFormatError ||
      error instanceof ImportRefusedError
    )
      throw new OperationInputError(
        `Chart ${agentInput(id)} is damaged. Check the file in OpenStudio.`,
      );
    throw error;
  }
}

/**
 * What a person set on a chart since an agent last saved it. Read it after the chart and before a
 * save guarded by that chart's revision, so an edit in between makes the save stale.
 */
export async function readPersonParts(context: ToolContext, id: string): Promise<PersonParts> {
  return (await context.store.personParts?.(id)) ?? { status: 'none' };
}

/** The refusal for an incomplete pin, naming the previewed calls when there are any. */
function missingPinMessage(preview?: boolean | string): string {
  return typeof preview !== 'string'
    ? 'Supply the chart id and revision from read_chart.'
    : `To preview ${preview}, read the chart with read_chart, then resend this call with its id and revision.`;
}

/**
 * Read the requested snapshot once, before loading map boundaries or applying preview edits.
 * A preview requires a pin. A named batch also identifies the calls in the refusal.
 * @throws {OperationInputError} When a preview or revision has no complete chart pin.
 * @throws {StaleWriteError} When the caller inspected a different revision.
 */
export async function readInspection(
  context: ToolContext,
  target: { id?: string; revision?: number; preview?: boolean | string },
) {
  const { revision } = target;
  if ((target.preview || revision !== undefined) && (!target.id || revision === undefined))
    throw new OperationInputError(missingPinMessage(target.preview));
  const id = resolveChartId(target, context);
  const current = await readLiveChart(context, id);
  if (revision !== undefined && current.revision !== revision)
    throw new StaleWriteError(
      'The chart has changed. Read it again with read_chart.',
      current.record.meta,
    );
  return { id, ...current };
}

/** Match the HTTP chart routes' derived-meta and caller-meta save branches. */
export async function saveChart(
  context: ToolContext,
  id: string,
  project: StudioProject,
  options: { expectedRevision: number | null; origin?: PutOptions['origin'] },
): Promise<ChartMeta> {
  resolveChartId({ id }, context);
  const body = serializeProject(project);
  const putOptions = { expectedRevision: options.expectedRevision, origin: options.origin };
  let saved: ChartMeta;
  if (context.store.derivesMeta) {
    saved = await context.store.put({ meta: { id }, body }, putOptions);
  } else {
    const previous = await context.store.getMeta(id);
    const meta = deriveMeta(id, body, previous, context.now());
    saved = await context.store.put({ meta, body }, putOptions);
  }
  // An alternate starts a new history. The revision read earlier belongs to its source.
  if (options.expectedRevision === null) delete context.call.revisionBefore;
  context.call.chartId = saved.id;
  context.call.revisionAfter = saved.revision;
  return saved;
}

/**
 * Prepare a saved or proposed chart for an inspection after any repair has been applied.
 * @throws {ProjectFormatError} When the recipe cannot prepare current rows.
 * @throws {GeographyLoadError} When a boundary set fails to load.
 */
export function attachedInspection(context: ToolContext, project: StudioProject) {
  return context.boundaries.attachedCopy(requireCurrentRows(project));
}
