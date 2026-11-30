/** Wires the Chart type tab's sections to one refusal state. */

import { profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { ColumnsSection } from './ColumnsSection';
import { CommitAlert } from './CommitAlert';
import { CustomChartNotice } from './CustomChartNotice';
import { Suggestions } from './Suggestions';
import { Gallery } from './TypeGallery';
import { useCommitFailure } from './useCommitFailure';

/**
 * Shows the chart type sections with shared operation commands and failures.
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function ChartTypeTab(): JSX.Element {
  const commands = useEditor();
  const { spec } = commands;
  const inputSpec = columnInputSpec(commands.state.history.present);
  const profile = profileColumns(inputSpec);
  const assignment = readAssignment(spec, commands.state.history.present.recipe);
  const commit = useCommitFailure(spec);
  const props = { spec, profile, commands, commit };
  return (
    <div className="grid">
      <CustomChartNotice />
      <ColumnsSection {...props} assignment={assignment} />
      <Suggestions
        {...props}
        inputSpec={inputSpec}
        assignment={assignment}
        question={commands.state.question ?? undefined}
      />
      <Gallery {...props} />
      <CommitAlert
        failure={commit.failure}
        onApplied={commit.clear}
        onRefused={(message) => commit.attempt(() => ({ ok: false, reason: 'refused', message }))}
      />
    </div>
  );
}
