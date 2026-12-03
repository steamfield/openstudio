/** The selected public dataset in full, with the one action that builds a chart from it. */

import type { DatasetSummary } from './client';

/** Props for {@link DatasetDetail}. */
export interface DatasetDetailProps {
  dataset: DatasetSummary;
  /** True while this dataset's chart is being created. */
  pending: boolean;
  disabled: boolean;
  onUse(): void;
}

/** Scaffold: built in phase 4 lane b. */
export function DatasetDetail({ dataset }: DatasetDetailProps) {
  return <h2>{dataset.name}</h2>;
}
