import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '../src/chart-record';
import type { ChartMeta, ChartRecord } from '../src/types';

/** Historical revenue schema: API file-store/review callers replace company/revenue rows directly. */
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
