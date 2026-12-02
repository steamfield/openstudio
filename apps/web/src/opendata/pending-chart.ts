/** The empty chart a search result starts. */

import { tableProject } from '@openstudio/core/new-chart';
import type { StudioProject } from '@openstudio/core/project';
import type { ThemeInput } from '@openstudio/core/theme/types';
import type { DatasetSummary } from './client';

/** The identity field of a table with no columns yet, as an import would name it. */
const ROW_KEY = '_rowId';

/**
 * An empty table chart named for `dataset`, in `theme` when given. The library lists a chart by
 * its title, so the new chart appears under the dataset's name until the assistant fills it.
 */
export function pendingChartProject(dataset: DatasetSummary, theme?: ThemeInput): StudioProject {
  // OpenChart refuses a spec with no data rows, so the table holds one row with no columns.
  const placeholder = { [ROW_KEY]: crypto.randomUUID() };
  const project = tableProject({ rows: [placeholder], fields: {}, key: ROW_KEY }, theme);
  return {
    ...project,
    spec: { ...project.spec, chrome: { ...project.spec.chrome, title: dataset.name } },
  };
}
