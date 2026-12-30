/** Names the same change for a manual import and an accepted data proposal. */
import { isPendingData } from '@openstudio/core/pending-data';
import type { StudioProject } from '@openstudio/core/project';

/** The placeholder in a new table is never an imported row. */
export function rowCount(project: StudioProject) {
  const count = isPendingData(project) ? 0 : project.source.length;
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'row' : 'rows'}`;
}

/** The transcript boundary between two sets of rows. */
export function importDivider(before: StudioProject, current: StudioProject) {
  return `Data changed: ${rowCount(before)} to ${rowCount(current)}.`;
}
