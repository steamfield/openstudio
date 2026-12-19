/** Filing and retention rules shared by browser storage adapters. */
import type { ProjectCatalogue } from './projects';
import type { ChartMeta, PurgeOptions } from './types';
/**
 * A private copy of `catalogue` whose assignments have no prototype, so chart ids such as
 * `constructor` are ordinary keys.
 */
export function catalogueDraft(catalogue: ProjectCatalogue): ProjectCatalogue {
  return {
    projects: structuredClone(catalogue.projects),
    assignments: Object.assign(Object.create(null), catalogue.assignments),
  };
}

/** `meta` with the chart's current filing in place of whatever filing it carried. */
export function withFiling(meta: ChartMeta, catalogue: ProjectCatalogue): ChartMeta {
  const { projectId: _stored, ...rest } = meta;
  const projectId = Object.hasOwn(catalogue.assignments, meta.id)
    ? catalogue.assignments[meta.id]
    : undefined;
  return projectId === undefined ? rest : { ...rest, projectId };
}

/** Whether `purge` permanently removes a chart: expired, confirmed when fenced, not kept. */
export function isPurgeable(
  { id, deletedAt }: ChartMeta,
  before: number,
  { keep, only }: PurgeOptions,
): boolean {
  if (deletedAt === undefined || deletedAt >= before || keep?.includes(id)) return false;
  return only === undefined || only.includes(id);
}
