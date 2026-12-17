import { OperationInputError } from '@openstudio/core/operations/types';
import { requireCurrentRows } from '@openstudio/core/preparation';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord, PutOptions } from '@openstudio/library/types';
import { agentInput } from './results';
import type { ToolContext } from './run';

/** Omitted ids target the chart in the most recently visible editor tab. */
export function resolveChartId(input: { id?: string }, context: ToolContext): string {
  const id = input.id === undefined ? context.openChart() : input.id;
  if (id === null) {
    const error = new ChartNotFoundError('');
    error.message = 'No chart is open in the editor. Name one with id.';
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
  return { project: parseProject(record.body), revision: record.meta.revision, record };
}

/**
 * Read the requested snapshot once, before loading map boundaries or applying preview edits.
 * @throws {OperationInputError} When a preview or revision has no complete chart pin.
 * @throws {StaleWriteError} When the caller inspected a different revision.
 */
export async function readInspection(
  context: ToolContext,
  target: { id?: string; revision?: number; preview?: boolean },
) {
  const { revision } = target;
  if ((target.preview || revision !== undefined) && (!target.id || revision === undefined))
    throw new OperationInputError('Supply the chart id and revision from read_chart.');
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
