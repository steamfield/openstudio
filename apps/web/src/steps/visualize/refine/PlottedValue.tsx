/** Says which number column a Bar or Column plots when the data has others to compare. */

import { profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { CommitAlert } from '../chart-type/CommitAlert';
import { CompareValues, comparisonOf } from '../chart-type/CompareValues';
import { useTypeChange } from '../chart-type/TypeChange';
import { useCommitFailure } from '../chart-type/useCommitFailure';

/**
 * Names the plotted column above the Refine sections and offers the Chart type tab's comparison.
 * Draws nothing when there is no other column to compare.
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function PlottedValue(): JSX.Element | null {
  const { spec, state } = useEditor();
  const project = state.history.present;
  const commit = useCommitFailure(spec);
  // A comparison only switches to a grouped type, so there is no map picker to open.
  const change = useTypeChange(commit, () => {});
  const comparison = useMemo(() => {
    if (project.chartType !== 'bar' && project.chartType !== 'column') return null;
    return comparisonOf({
      spec,
      profile: profileColumns(columnInputSpec(project)),
      assignment: readAssignment(spec, project.recipe),
    });
  }, [project, spec]);
  if (!comparison) return null;
  return (
    <div className="grid gap-2 border-b border-line p-3">
      <p className="type-body text-ink-2 wrap-anywhere">{`Showing ${comparison.current}`}</p>
      <CompareValues comparison={comparison} propose={change.propose} />
      <CommitAlert commit={commit} />
      {change.dialog}
    </div>
  );
}
