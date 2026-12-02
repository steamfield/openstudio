/** The public-data plan an author reviews before importing. */
import type { QueryOutline } from '@openstudio/core/opendata/query-outline';
import type { ProposedData } from '../opendata/tools';

export interface DataPlanCardProps {
  proposed: ProposedData;
  outline: QueryOutline;
  onUse(): void;
  onRevise(text: string): void;
  busy: boolean;
}

export function DataPlanCard(_props: DataPlanCardProps) {
  return null;
}
