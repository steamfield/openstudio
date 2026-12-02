import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { isChartId } from '@openstudio/library/chart-id';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError } from '@openstudio/library/errors';
import type { ChartMeta, ChartRecord } from '@openstudio/library/types';
import type { ToolContext } from './run';

/** Phase 1 requires an explicit chart id; editor presence follows in phase 5. */
export function resolveChartId(input: { id?: string }, _context: ToolContext): string {
  if (typeof input.id !== 'string' || !isChartId(input.id))
    throw new ChartNotFoundError(String(input.id ?? ''));
  return input.id;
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

/** Match the HTTP chart routes' derived-meta and caller-meta save branches. */
export async function saveChart(
  context: ToolContext,
  id: string,
  project: StudioProject,
  options: { expectedRevision: number | null; origin?: unknown },
): Promise<ChartMeta> {
  resolveChartId({ id }, context);
  const body = serializeProject(project);
  const putOptions = { expectedRevision: options.expectedRevision };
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
