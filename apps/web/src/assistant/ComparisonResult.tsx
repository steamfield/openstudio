/** Shows a calculated comparison and whether it was sent to the model. */
import type { Comparison } from '@openstudio/core/assistant/compare';

export interface ComparisonResultProps {
  /** Absent once the tab that calculated a local answer is gone. */
  comparison?: Comparison;
  local: boolean;
}

export function ComparisonResult(_props: ComparisonResultProps) {
  return null;
}
