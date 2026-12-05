/** Recipe mutations and undo labels for the Data step. */

import { type Preparation, prepareProject, type StudioProject } from '../project';
import { dataStepsView, withDataSteps } from '../recipe/data-steps';
import type { OperationContext } from './types';

/** The displayed recipe draft, or an explicit request to restore the source rows. */
export interface DataPreparation extends Preparation {
  restore?: true;
}

/**
 * Applies the displayed preparation or restores every Data-owned step, then prepares the rows.
 * @throws {Error} When the recipe cannot be prepared or id allocation fails.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
export function prepareData(
  project: StudioProject,
  draft: DataPreparation,
  context: OperationContext,
): StudioProject {
  const mode = draft.restore ? 'restore' : 'apply';
  const recipe = withDataSteps(project.recipe, draft, () => context.newId(), mode);
  if (
    recipe.length === project.recipe.length &&
    recipe.every((step, i) => step === project.recipe[i])
  )
    return project;
  return prepareProject(project, recipe);
}

/**
 * Changes or removes the displayed Data filter.
 * @throws {Error} When the recipe cannot be prepared or id allocation fails.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
export function setFilter(
  project: StudioProject,
  filter: Preparation['filter'],
  context: OperationContext,
): StudioProject {
  return prepareData(project, { ...dataStepsView(project.recipe), filter }, context);
}

/**
 * Changes or removes the displayed Data summary.
 * @throws {Error} When the recipe cannot be prepared or id allocation fails.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
export function setSummary(
  project: StudioProject,
  summary: Preparation['summary'],
  context: OperationContext,
): StudioProject {
  return prepareData(project, { ...dataStepsView(project.recipe), summary }, context);
}

/** Names the filter being set or removed. */
export function filterLabel(filter?: Preparation['filter']): string {
  return filter ? `Filter to ${filter.field} ${filter.value || '(missing)'}` : 'Remove the filter';
}

/** Names the summary being set or removed. */
export function summaryLabel(summary?: Preparation['summary']): string {
  if (!summary) return 'Remove the summary';
  const { groupby, field, op, period } = summary;
  const measure = op === 'count' ? 'count of rows' : `${op} of ${field}`;
  const groups = groupby.map((key) => (key === period?.field ? `${key} (${period.unit})` : key));
  const last = period && groups.length > 1 ? groups.pop() : undefined;
  return `Summarize: ${measure} by ${groups.join(', ')}${last !== undefined ? ` and ${last}` : ''}`;
}

/** Names a restoration, a single displayed step change, or the whole preparation. */
export function preparationLabel(
  { filter, summary, restore }: DataPreparation,
  project: StudioProject,
): string {
  if (restore) {
    return project.recipe.some((step) => step.owner === 'columns')
      ? 'Clear Data preparation'
      : 'Restore all source rows';
  }
  const current = dataStepsView(project.recipe);
  const filterChanged =
    current.filter?.field !== filter?.field || current.filter?.value !== filter?.value;
  const summaryChanged =
    current.summary?.period?.field !== summary?.period?.field ||
    current.summary?.period?.unit !== summary?.period?.unit ||
    current.summary?.op !== summary?.op ||
    current.summary?.field !== summary?.field ||
    JSON.stringify(current.summary?.groupby) !== JSON.stringify(summary?.groupby);
  if (filterChanged === summaryChanged) return 'Apply preparation';
  return filterChanged ? filterLabel(filter) : summaryLabel(summary);
}
