/** One OpenData search result: what the dataset is, where it's from, and the action that uses it. */

import type { DatasetSummary } from './client';

/** Props for {@link DatasetCard}. */
export interface DatasetCardProps {
  dataset: DatasetSummary;
  disabled: boolean;
  onBuild(): void;
}

/** Renders one search result card. */
export function DatasetCard(props: DatasetCardProps) {
  throw new Error(`not implemented: DatasetCard(${props.dataset.ref})`);
}
