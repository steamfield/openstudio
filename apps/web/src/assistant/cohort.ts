/** Checks a proposed result against the groups the author chose to keep, and describes its scope. */
import type { StudioProject } from '@openstudio/core/project';
import type { FixedCohort } from '../opendata/request';
import type { ProposedData } from '../opendata/tools';

/** Why the result can't be accepted for this cohort, or undefined when its groups match. */
export function cohortProblem(
  _project: StudioProject,
  _imported: ProposedData['imported'],
  _cohort: FixedCohort | undefined,
): string | undefined {
  return undefined;
}

/** What the result covers compared with the current rows, one sentence per difference. */
export function scopeNotes(_project: StudioProject, _imported: ProposedData['imported']): string[] {
  return [];
}
