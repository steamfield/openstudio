/**
 * Projects with a broken recipe step, as a replace leaves them once the new data lacks a column
 * only a step reads: new source rows, the step kept, and the last good rows still in `spec.data`.
 * Built through the real operations so they look like what an author's steps produce.
 */

import { importDelimited } from '../../src/document';
import { tableProject } from '../../src/new-chart';
import type { OperationName } from '../../src/operations/types';
import { prepareProject, type StudioProject } from '../../src/project';
import type { RecipeStep } from '../../src/recipe/types';
import { run } from './operation-assertions';
import { dataTable } from '../generate/tables-custom';

/** Row identities with `prefix` and 1, 2 and on, so whole projects can be compared. */
export function counter(prefix = ''): () => string {
  let id = 0;
  return () => `${prefix}${++id}`;
}

/**
 * `project` after the operation `name` with `input`, as the control that sends it leaves it.
 * @throws Error with the refusal's message when the operation does not apply.
 */
export function after(project: StudioProject, name: OperationName, input: unknown): StudioProject {
  const result = run(project, name, input);
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

/** The Data filter that keeps the West rows. */
export const westOnly = {
  id: 'west',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
} satisfies RecipeStep;

/**
 * "Western sales", Lines of value by year over the West rows, after a replace with
 * `year,value` rows 2024 to 2026 (values 7, 8, 9) that have no Region: the filter is broken and
 * `spec.data` still holds the West rows (2024 and 2025, values 4 and 5).
 */
export function brokenFilterChart(): StudioProject {
  const table = tableProject(
    importDelimited(dataTable([
  { "Region": "West", "year": "2024", "value": "4" },
  { "Region": "East", "year": "2024", "value": "6" },
  { "Region": "West", "year": "2025", "value": "5" }
]).csv, counter()),
  );
  const assignment = { labels: ['year'], values: ['value'] };
  const lines = after(prepareProject(table, [westOnly]), 'chartType.choose', { type: 'line', assignment });
  const charted = after(lines, 'document.rename', { title: 'Western sales' });
  const replacement = importDelimited(dataTable([
  { "year": "2024", "value": "7" },
  { "year": "2025", "value": "8" },
  { "year": "2026", "value": "9" }
]).csv, counter('n'));
  const { Region: _region, ...sourceFields } = charted.sourceFields ?? {};
  const sourceColumns = charted.sourceColumns?.filter(({ key }) => key !== 'Region');
  return { ...charted, source: replacement.rows, sourceFields, sourceColumns };
}
