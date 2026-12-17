import { OperationInputError } from '@openstudio/core/operations/types';
import { requireCurrentRows } from '@openstudio/core/preparation';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord, PutOptions } from '@openstudio/library/types';
import { agentInput } from './results';
import type { ToolContext } from './run';

/** The refusal when an omitted id finds no chart in a visible editor tab; a hidden tab is still open. */
export const NO_VISIBLE_EDITOR =
  'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.';

/** The model-facing description of every tool's optional chart id. */
export const CHART_ID_DESCRIPTION =
  'Chart ID from list_charts or an earlier result; keep it for later calls. Omit it only to use the chart in the most recently visible editor tab. A hidden tab is still open but never targeted: with no visible editor tab, bring the chart forward or use list_charts and supply its ID. If unsure which chart is meant, ask before writing.';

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
  return { project: parseProject(record.body), revision: record.meta.revision, record };
}

/** The refusal for an incomplete pin, naming the previewed calls when there are any. */
function missingPinMessage(previewing?: string): string {
  return previewing === undefined
    ? 'Supply the chart id and revision from read_chart.'
    : `To preview ${previewing}, read the chart with read_chart, then resend this call with its id and revision.`;
}

/**
 * Read the requested snapshot once, before loading map boundaries or applying preview edits.
 * `previewing` names the proposed calls for the refusal when the pin is incomplete.
 * @throws {OperationInputError} When a preview or revision has no complete chart pin.
 * @throws {StaleWriteError} When the caller inspected a different revision.
 */
export async function readInspection(
  context: ToolContext,
  target: { id?: string; revision?: number; preview?: boolean; previewing?: string },
) {
  const { revision } = target;
  if ((target.preview || revision !== undefined) && (!target.id || revision === undefined))
    throw new OperationInputError(missingPinMessage(target.previewing));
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
