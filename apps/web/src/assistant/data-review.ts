/** Determines which reviewed imports still apply to the current chart. */
import { sameJson } from '@openstudio/core/document';
import { isAttachedCopy, withoutBundledGeometry } from '@openstudio/core/geography/reference';
import type { ImportOption, ImportPlan } from '@openstudio/core/opendata/import-plan';
import type { StudioProject } from '@openstudio/core/project';
import type { Connection, OrganizationView } from './assistant-session';
import type { ScopeNote } from './cohort';
import { reviewCopy } from './data-review-copy';
import { type PeriodReview, reviewPeriods } from './import-handoff';

/** The reviewed calls and their visible outcome. A candidate project never leaves planning. */
export interface ReviewedOption extends Omit<ImportOption, 'project'> {
  periods?: PeriodReview;
  preview: string | null;
  signature: string;
}

/** A finished proposal's compatibility and any reason to withhold approval. */
export interface DataReview {
  status: 'current' | 'refused' | 'stale' | 'readOnly' | 'accepted';
  reason?: string;
  options: ReviewedOption[];
  recheck?: boolean;
  /** How the result's groups, dates, rows and units differ from the chart. */
  scope?: ScopeNote[];
  /** The result dropped or added groups the author chose to keep. */
  changedCohort?: true;
}

/** The provider and policy under which a query may run. Usage updates do not change it. */
export function destination(connection: Connection, policy?: OrganizationView) {
  if (
    connection.state !== 'connected' ||
    !connection.model ||
    policy?.error ||
    policy?.status === 'unavailable'
  )
    return;
  const { key, model, organization } = connection;
  return JSON.stringify([
    key.provider,
    key.baseUrl,
    model,
    organization,
    policy?.host,
    policy?.status,
    policy?.rows,
    policy?.ownKeys,
  ]);
}

/** An attached copy of the same map is still the chart the author reviewed. */
export function sameChart(base: StudioProject, project: StudioProject) {
  return base === project || isAttachedCopy(base, project);
}

/** Edits can be rechecked locally only while the original rows and query still match. */
export function sameSource(base: StudioProject, project: StudioProject) {
  return (
    (base.dataOrigin === project.dataOrigin || sameJson(base.dataOrigin, project.dataOrigin)) &&
    (base.source === project.source || sameJson(base.source, project.source))
  );
}

/** Snapshots calls and visible results independently of the proposal's mutable row arrays. */
export function reviewedPlan(
  plan: ImportPlan,
  draw: (spec: StudioProject['spec']) => string | null,
  before: StudioProject,
  accepted: boolean,
): DataReview {
  const options = plan.options.map(({ project, ...option }) => ({
    ...option,
    periods: reviewPeriods(before, project, accepted),
    preview: draw(project.spec),
    signature: JSON.stringify([option, withoutBundledGeometry(project).spec]),
  }));
  return { status: plan.refusal ? 'refused' : 'current', reason: plan.refusal, options };
}

/** Rechecks access and identity without running operations on every editor render. */
export function reviewState(
  plan: DataReview,
  base: StudioProject,
  project: StudioProject,
  editRefusal: string | undefined,
  original: string | undefined,
  current: string | undefined,
): DataReview {
  if (plan.status === 'accepted') return plan;
  const blocked = (status: 'stale' | 'readOnly', reason: string, recheck = false): DataReview => ({
    status,
    reason,
    recheck,
    options: plan.options,
    ...(plan.scope && { scope: plan.scope }),
    ...(plan.changedCohort && { changedCohort: true }),
  });
  if (editRefusal) return blocked('readOnly', editRefusal);
  if (!current) return blocked('readOnly', reviewCopy.unavailable);
  if (!sameChart(base, project)) {
    if (!sameSource(base, project)) return blocked('stale', reviewCopy.source);
    return blocked('stale', reviewCopy.chart, true);
  }
  if (current !== original) return blocked('readOnly', reviewCopy.destination, true);
  return plan;
}

/** Only an option from this review can authorize a conversion or removal. */
export function approvedOption(review: DataReview, option?: ReviewedOption, approved = false) {
  if (review.status !== 'current' && review.status !== 'refused') return;
  const choice = option ?? review.options.find((item) => item.route === 'direct');
  if (!choice || !review.options.includes(choice) || (choice.removes && !approved)) return;
  return choice;
}
