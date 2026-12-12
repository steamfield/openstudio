/** Shared operation calls, normalizers and race helpers for the change_chart tests. */
import { importDelimited } from '@openstudio/core/document';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';

export const calls = [
  { name: 'document.rename', input: { title: 'First' } },
  { name: 'axis.setTitle', input: { axis: 'y', title: 'Revenue' } },
  { name: 'document.rename', input: { title: 'Final' } },
] as const;

/** Compare persisted projects independently of ids consumed by the HTTP envelope. */
export function normalize(project: StudioProject): StudioProject {
  const persisted = parseProject(serializeProject(project));
  const key = persisted.sourceKey;
  if (!key) return persisted;
  const ids = new Map(persisted.source.map((row, index) => [row[key], `row-${index + 1}`]));
  const references = (value: unknown) =>
    JSON.parse(JSON.stringify(value), (_key, item: unknown) =>
      typeof item === 'string' && ids.has(item) ? ids.get(item) : item,
    );
  return {
    ...persisted,
    source: persisted.source.map((row) => ({ ...row, [key]: ids.get(row[key]) })),
    spec: references(persisted.spec),
    ...(persisted.recipe ? { recipe: references(persisted.recipe) } : {}),
  };
}

export function clean(result: { content: unknown; isError?: boolean }) {
  return {
    content: result.content,
    ...(result.isError === undefined ? {} : { isError: result.isError }),
  };
}

export function competingProject(
  project: Parameters<typeof applyOperation>[0],
  context: Parameters<typeof applyOperation>[2],
) {
  const result = applyOperation(
    project,
    { name: 'document.rename', input: { title: 'Competing' } },
    context,
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

export function replacementAfterRace(
  project: Parameters<typeof applyOperation>[0],
  context: Parameters<typeof applyOperation>[2],
) {
  const result = applyOperation(
    project,
    {
      name: 'data.replaceData',
      input: {
        imported: importDelimited('company,year,revenue\nAmazon,2024,100'),
        mapping: { company: 'company', year: 'year', revenue: 'revenue' },
      },
    },
    context,
  );
  if (!result.ok) throw new Error(result.message);
  return result;
}
