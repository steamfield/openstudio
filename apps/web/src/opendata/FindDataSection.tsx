/** The "Find public data" section on the new-chart screen: search, results, and the search cap. */

import type { DatasetSummary, OpenDataClient } from './client';
import type { FindDataRequest } from './pending-chart';

/** Props for {@link FindDataSection}. */
export interface FindDataSectionProps {
  client: OpenDataClient;
  disabled: boolean;
  /** Starts a chart for the assistant from a result. */
  onBuild(request: FindDataRequest, dataset: DatasetSummary): void;
  /** A table pasted into the search field, for the page's paste path. */
  onTablePaste(text: string): void;
}

/** Renders the search section. */
export function FindDataSection(props: FindDataSectionProps) {
  throw new Error(`not implemented: FindDataSection(${props.disabled})`);
}
