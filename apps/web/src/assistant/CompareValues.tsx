/** Lets the author choose the fields and period of a comparison without a model. */
import type { CompareInput } from '@openstudio/core/assistant/compare';
import type { StudioProject } from '@openstudio/core/project';

export interface CompareValuesProps {
  project: StudioProject;
  disabled: boolean;
  onCompare(input: CompareInput): void;
}

export function CompareValues(_props: CompareValuesProps) {
  return null;
}
