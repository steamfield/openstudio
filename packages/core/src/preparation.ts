/** Reader files and calculations need actual observations and a working recipe. */

import { ProjectFormatError } from './errors';
import { isPendingData } from './pending-data';
import type { StudioProject } from './project';
import { brokenSteps } from './recipe/broken';
import { KIND_NAMES } from './recipe/labels';
import { rowIdentities } from './row-identities';

/** Explain a pending import or the first repair without quoting predicates or values from the old rows. */
export function preparationProblem(project: StudioProject): string | undefined {
  if (isPendingData(project))
    return 'Waiting for data. Go to the Data step to continue setup or import a table.';
  if (!project.recipe.length) return;
  const [problem] = brokenSteps(project.source, project.recipe);
  if (!problem) return;
  const { step, missing, taken } = problem;
  const name = (key: string) => {
    if (project.columns?.[key]?.hidden) return 'a hidden column';
    if (rowIdentities(project).has(key)) return 'a row identifier';
    return key.length > 80 ? `${key.slice(0, 80)}…` : key;
  };
  const kind = KIND_NAMES[step.kind];
  const reason = [
    missing.length ? `${kind} needs ${name(missing[0])}.` : '',
    taken.length ? `The derived column ${name(taken[0])} already exists.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `Showing previous data. ${reason} Repair the recipe before using these rows.`;
}

/**
 * Refuse reader output from a placeholder or the last good picture. Project backups remain available.
 * @throws {ProjectFormatError} When data is missing or a recipe cannot produce current rows.
 */
export function requireCurrentRows(project: StudioProject): StudioProject {
  const issue = preparationProblem(project);
  if (issue) throw new ProjectFormatError(issue);
  return project;
}
