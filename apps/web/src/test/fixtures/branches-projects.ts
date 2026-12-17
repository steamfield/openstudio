/** The library-visits assignment from the friction report: branches by visits, Lake first. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';

/** Lake first and Central leading: the rows the reporter pasted. */
export const BRANCH_ROWS: readonly DataRow[] = [
  { Branch: 'Lake', Visits: 3200 },
  { Branch: 'Central', Visits: 8700 },
  { Branch: 'Hill', Visits: 4200 },
  { Branch: 'Valley', Visits: 6700 },
  { Branch: 'West', Visits: 3500 },
];

/** A Bar or Column of `rows` by Branch and Visits, as pasting them and choosing the type makes it. */
export function branchesProject(
  type: 'bar' | 'column' = 'bar',
  rows: readonly DataRow[] = BRANCH_ROWS,
): StudioProject {
  return chartProject(type, {
    table: dataTable(rows, { roles: { labels: ['Branch'], values: ['Visits'] } }),
    title: 'Library visits',
    refine: 0,
  });
}

/**
 * An imported Bar spec of `rows`. Operations refuse a Bar with repeated labels, so a chart that
 * repeats one arrives only as an imported or hand-edited document.
 */
export function importedBranches(rows: readonly DataRow[]): StudioProject {
  return newProject({
    mark: 'bar',
    data: dataTable(rows).rows,
    encoding: {
      x: { field: 'Visits', type: 'quantitative' },
      y: { field: 'Branch', type: 'nominal' },
    },
    chrome: { title: 'Library visits' },
  });
}
