/** The empty chart a search result starts. */

import { pendingTableProject } from '@openstudio/core/new-chart';
import type { StudioProject } from '@openstudio/core/project';
import type { StartingTheme } from '@openstudio/core/theme/types';
import type { DatasetSummary } from './client';

/**
 * An empty table chart named for `dataset`, in `theme` when given. The library lists a chart by
 * its title, so the new chart appears under the dataset's name until the assistant fills it.
 */
export function pendingChartProject(dataset: DatasetSummary, theme?: StartingTheme): StudioProject {
  return pendingTableProject(dataset.name, theme);
}
