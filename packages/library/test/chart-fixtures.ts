import { pendingTableProject } from '@openstudio/core/new-chart';
import { applyOperations } from '@openstudio/core/operations/apply';
import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { SOCIAL_TARGETS } from '@openstudio/core/social-sizes';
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

/** A store-ready record of the identity-only table a find-data request starts, waiting for data. */
export function pendingChartFixture(id = 'chart-1', title = 'HUD Fair Market Rents'): ChartRecord {
  const project = pendingTableProject(title);
  const body = serializeProject(project);
  return {
    meta: { ...recordFor(project, null, 100), id, bytes: new TextEncoder().encode(body).length },
    body,
  };
}

/**
 * A store-ready chart with the note `peak` moved on Instagram portrait and the legend placed on
 * LinkedIn landscape, made through the operations the editor sends and saved at version 5.
 */
export function socialChartFixture(id = 'social-chart'): ChartRecord {
  const base = titledChart('Placed');
  const [first] = base.spec.data;
  const [portrait, , , linkedin] = SOCIAL_TARGETS;
  const result = applyOperations(
    base,
    [
      {
        name: 'annotation.add',
        input: {
          draft: {
            kind: 'text',
            axis: 'y',
            x: String(first.year),
            y: String(first.revenue),
            text: 'Peak',
          },
        },
      },
      {
        name: 'social.setNoteOffset',
        input: { target: portrait, annotationId: 'peak', dx: 8, dy: -16 },
      },
      { name: 'social.setLegendPosition', input: { target: linkedin, position: 'bottom' } },
    ],
    { now: () => 0, newId: () => 'peak' },
  );
  if (!result.ok) throw new Error(`The social chart fixture was refused: ${result.message}`);
  const body = serializeProject(result.project);
  return { meta: { ...recordFor(result.project, null, 100), id }, body };
}
