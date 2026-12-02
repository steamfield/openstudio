/** The find-data request a search result hands to the editor through `history.state`. */

import type { DatasetSummary } from './client';

/** What the assistant is asked to find when the chart opens. Plain JSON, so history can clone it. */
export interface FindDataRequest {
  /** The author's search text. */
  question: string;
  /** The dataset the author picked, `provider/slug`. */
  dataset: string;
  /** What the search said about that dataset, so the editor can describe it without searching again. */
  summary: DatasetSummary;
}

/** The `history.state` key that carries a `FindDataRequest` to the opened chart. */
export const FIND_DATA_STATE_KEY = 'findData';
