/** Shared result normalizers and creation helpers for the chart tool tests. */
import { identityColumns } from '@openstudio/core/assistant/withheld';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { writeResult } from '../../src/mcp/results';

export function clean(result: { content: unknown; isError?: boolean }) {
  return {
    content: result.content,
    ...(result.isError === undefined ? {} : { isError: result.isError }),
  };
}

export async function createdResult(
  context: Parameters<typeof writeResult>[0],
  project: Parameters<typeof writeResult>[1]['project'],
) {
  const meta = deriveMeta('chart-1', serializeProject(project), null, 100);
  return await writeResult(context, {
    id: 'chart-1',
    revision: 1,
    labels: [`Created ${meta.typeLabel} "${meta.title}"`],
    notes: [
      'Theme: Clarity, as new charts start. Change it with the theme operations.',
      'No editor tab is open to show it; the Editor link below opens it.',
    ],
    project,
  });
}

export const csv = 'year,value\n2022,10\n2023,20\n2024,30';

/** Request ids also consume UUIDs; compare generated row identities by their source position. */
export function normalizeIdentities(project: StudioProject): unknown {
  const identities = new Map<unknown, string>();
  const { rows } = identityColumns(project);
  project.source.forEach((row, index) => {
    for (const key of rows) {
      if (row[key] !== undefined) identities.set(row[key], `row-${index + 1}`);
    }
  });
  const rewrite = (value: unknown): unknown => {
    if (identities.has(value)) return identities.get(value);
    if (Array.isArray(value)) return value.map(rewrite);
    if (isPlainObject(value))
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item)]));
    return value;
  };
  return rewrite(project);
}
