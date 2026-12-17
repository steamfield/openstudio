/** The previous picture can stay on the desk while a broken recipe blocks current output. */
import { ProjectFormatError } from './errors';
import type { StudioProject } from './project';
import { brokenSteps } from './recipe/broken';
import { KIND_NAMES } from './recipe/labels';

/** Explain the first repair without quoting predicates or values from the old rows. */
export function preparationProblem(project: StudioProject): string | undefined {
  if (!project.recipe.length) return;
  const [problem] = brokenSteps(project.source, project.recipe);
  if (!problem) return;
  const { step, missing, taken } = problem;
  const name = (key: string) => {
    if (project.columns?.[key]?.hidden) return 'a hidden column';
    if (project.sourceKey === key || project.spec.fields?.[key]?.role === 'identity')
      return 'a row identifier';
    return key.length > 80 ? key.slice(0, 80) + '…' : key;
  };
  const kind = KIND_NAMES[step.kind];
  const reason = [
    missing.length ? `${kind} needs ${name(missing[0])}.` : '',
    taken.length && step.kind === 'derive'
      ? `The derived column ${name(taken[0])} already exists.`
      : taken.length
        ? `${kind} cannot write ${name(taken[0])} because that column already exists.`
        : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `Showing previous data. ${reason} Repair the recipe before using these rows.`;
}

/**
 * Refuse reader output from the fallback picture. Project backups remain available.
 * @throws {ProjectFormatError} When the recipe cannot produce current rows.
 */
export function requireCurrentRows(project: StudioProject): StudioProject {
  const issue = preparationProblem(project);
  if (issue) throw new ProjectFormatError(issue);
  return project;
}
