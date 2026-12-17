/** Whether a chart is still waiting for its first data, by the same rule as a first import. */
import type { StudioProject } from './project';
import { tableOf } from './spec-kind';

/**
 * True when `project` is a table whose source rows carry no field other than their identity: the
 * placeholder a find-data request starts, which a first import fills with every imported column.
 * A filtered table keeps its source fields, so it is not pending.
 */
export function isPendingData(project: StudioProject): boolean {
  if (!tableOf(project.spec)) return false;
  return !project.source.some((row) =>
    Object.keys(row).some(
      (key) => key !== project.sourceKey && project.sourceFields?.[key]?.role !== 'identity',
    ),
  );
}
