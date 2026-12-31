/**
 * Wires the Chart type tab's sections to one refusal state, and the map tiles to the geography
 * picker.
 */

import { profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { ColumnsSection } from './ColumnsSection';
import { CustomChartNotice } from './CustomChartNotice';
import { Suggestions } from './Suggestions';
import { useTypeChange } from './TypeChange';
import { Gallery } from './TypeGallery';
import { useCommitFailure } from './useCommitFailure';
import { useMapPicker } from './useMapPicker';

/**
 * Shows the chart type sections with shared operation commands and failures.
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function ChartTypeTab(): JSX.Element {
  const commands = useEditor();
  const { spec } = commands;
  const project = commands.state.history.present;
  const inputSpec = useMemo(() => columnInputSpec(project), [project]);
  const profile = useMemo(() => profileColumns(inputSpec), [inputSpec]);
  const assignment = readAssignment(spec, project.recipe);
  const commit = useCommitFailure(spec);
  const map = useMapPicker();
  const change = useTypeChange(commit, map.open);
  const props = { spec, profile, commands, commit, propose: change.propose };
  return (
    <div className="grid">
      <CustomChartNotice />
      <ColumnsSection {...props} assignment={assignment} />
      <Suggestions
        {...props}
        inputSpec={inputSpec}
        question={commands.state.question ?? undefined}
      />
      <Gallery {...props} assignment={assignment} />
      {change.dialog}
      {map.dialogs}
    </div>
  );
}
