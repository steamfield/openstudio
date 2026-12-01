import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '../charts/chart-record';
import type { ChartMeta, ChartRecord } from '../store/types';

/** A revenue project with a specified title. */
export function titledChart(title: string) {
  return newProject({ ...revenueSpec, chrome: { ...revenueSpec.chrome, title } });
}

/** A store-ready record, with overrides for testing exceptional metadata or bodies. */
export function chartFixture(
  id = 'chart-1',
  fields: Partial<ChartMeta> = {},
  body?: string,
): ChartRecord {
  const project = titledChart(fields.title ?? 'Revenue');
  const raw = body ?? serializeProject(project);
  return {
    meta: {
      ...recordFor(project, null, 100),
      id,
      bytes: new TextEncoder().encode(raw).length,
      ...fields,
    },
    body: raw,
  };
}
