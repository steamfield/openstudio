/** The reporter's branch chart and receipt lines shared by the duplicate_chart tests. */
import { applyOperations } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';

/** Values only the authorized editor may see: the hidden column, its cells and the source query. */
export const PRIVATE_TEXT = ['Manager', 'Rosa Diaz', 'Omar Little', 'SELECT branch'];

/**
 * The branch assignment: a Broadsheet bar of visits by branch, sorted in the recipe, with a
 * highlight and note on Central, a hidden Manager column and the OpenData query it came from.
 */
export function branchAssignment(): StudioProject {
  const broadsheet = BUILT_IN_THEMES.find(({ id }) => id === 'broadsheet');
  if (!broadsheet) throw new Error('Missing the Broadsheet theme.');
  const table = dataTable([
    { Branch: 'Lake', Visits: 3200, Manager: 'Rosa Diaz' },
    { Branch: 'Central', Visits: 8700, Manager: 'Omar Little' },
    { Branch: 'Valley', Visits: 6700, Manager: 'Rosa Diaz' },
  ]);
  const result = applyOperations(
    pastedProject(table),
    [
      { name: 'chartType.choose', input: { type: 'bar' } },
      { name: 'data.setColumnHidden', input: { column: 'Manager', hidden: true } },
      { name: 'recipe.setSort', input: { by: [{ column: 'Visits', direction: 'descending' }] } },
      { name: 'colors.setHighlight', input: { values: ['Central'] } },
      {
        name: 'annotation.add',
        input: {
          draft: { kind: 'text', axis: 'x', x: '8700', y: 'Central', text: '2,000 ahead' },
        },
      },
      { name: 'theme.apply', input: { theme: broadsheet } },
    ],
    { now: () => 0, newId: () => 'lead' },
  );
  if (!result.ok) throw new Error(result.message);
  return {
    ...result.project,
    dataOrigin: {
      kind: 'opendata',
      title: 'Library visits',
      datasets: ['city/library-visits'],
      sql: 'SELECT branch, visits, manager FROM city/library-visits',
      params: [],
      retrievedAt: '2026-12-02T09:30:00.000Z',
      url: 'https://www.opendata.ai/datasets/city/library-visits',
    },
  };
}

/** The receipt's opening lines for a copy of `id` at `revision`, before the copy's own lines. */
export function sourceLines(id: string, revision: number, applied?: string): string[] {
  return [
    `Duplicated chart ${id} at revision ${revision}. The source was not changed, and later edits to it are not in the copy.`,
    ...(applied ? [`Applied to the copy only: ${applied}.`] : []),
    `Source chart: ${id}`,
    `Source revision: ${revision}`,
    `Source editor: http://127.0.0.1/#/chart/${id}`,
  ];
}
