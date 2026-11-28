import { CHART_TYPE_LABELS } from '../core/chart-type';
import { type StudioProject, serializeProject } from '../core/project';
import type { SupportedSpec } from '../core/spec-kind';
import type { ChartMeta } from '../store/types';

/** The chart's title text, with a fallback for empty titles. */
export function chartTitle(spec: SupportedSpec): string {
  const title = spec.chrome?.title;
  const value = typeof title === 'string' ? title : title?.text;
  return value?.trim() ? value : 'Untitled chart';
}

/** Builds metadata for a readable project, retaining its identity and creation time on edit. */
export function recordFor(
  project: StudioProject,
  previous: ChartMeta | null,
  now: number,
): ChartMeta {
  return {
    id: previous?.id ?? crypto.randomUUID(),
    title: chartTitle(project.spec),
    typeLabel: CHART_TYPE_LABELS[project.chartType],
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    revision: previous?.revision ?? 0,
    bytes: new TextEncoder().encode(serializeProject(project)).length,
    formatVersion: project.version,
    status: 'ok',
  };
}
