/**
 * Renaming a source column everywhere a project names it, so a rename is one change the chart
 * and the recipe follow. Lane 3/c implements it for `data.renameColumn`.
 */

import type { StudioProject } from './project';

/**
 * The project with column `from` called `to` in every place that names it: the source rows,
 * `sourceFields`, `sourceColumns`, `sourceKey`, `columns` (keeping `importedAs`), every recipe
 * step, the chart's encodings and table columns, and the published policy. The chart is
 * prepared again from the renamed recipe. Checking that `to` is a valid, free heading is the
 * caller's job.
 * @throws {ProjectFormatError} When the renamed recipe or chart does not prepare.
 * @throws {Error} "not implemented" until lane 3/c.
 */
export function renameColumn(_project: StudioProject, _from: string, _to: string): StudioProject {
  throw new Error('not implemented: renameColumn (lane 3/c)');
}
