/** One public-data search result as a row of the results list. */

import type { DatasetSummary } from './client';

/** Props for {@link DatasetRow}. */
export interface DatasetRowProps {
  dataset: DatasetSummary;
}

/** Scaffold: built in phase 4 lane b. */
export function DatasetRow({ dataset }: DatasetRowProps) {
  return <span>{dataset.name}</span>;
}
