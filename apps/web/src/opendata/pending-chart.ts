/** The empty chart a search result starts, and the find-data request it carries to the editor. */

import type { StudioProject } from '@openstudio/core/project';
import type { ThemeInput } from '@openstudio/core/theme/types';
import type { DatasetSummary } from './client';

/** What the assistant is asked to find when the chart opens. */
export interface FindDataRequest {
  /** The author's search text. */
  question: string;
  /** The dataset the author picked, `provider/slug`. */
  dataset: string;
}

/** The `history.state` key that carries a `FindDataRequest` to the opened chart. */
export const FIND_DATA_STATE_KEY = 'findData';

/** An empty table chart named for `dataset`, in `theme` when given. */
export function pendingChartProject(dataset: DatasetSummary, theme?: ThemeInput): StudioProject {
  throw new Error(`not implemented: pendingChartProject(${dataset.ref}, ${typeof theme})`);
}
