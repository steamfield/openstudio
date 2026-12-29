/** Offers the groups to keep when the author asks to see one period over time. */
import type { StudioProject } from '@openstudio/core/project';
import type { FixedCohort } from '../opendata/request';

export interface CohortChoiceProps {
  project: StudioProject;
  disabled: boolean;
  /** Fills the composer. Nothing is sent. */
  onChoose(question: string, cohort?: FixedCohort): void;
}

export function CohortChoice(_props: CohortChoiceProps) {
  return null;
}
