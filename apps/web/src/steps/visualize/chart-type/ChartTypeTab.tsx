/** Wires the Chart type tab's sections to one refusal state, and the map tile to its picker. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { type JSX, useState } from 'react';
import type { CommandDeps } from '../../../editor/commands/commands';
import {
  type BoundaryRun,
  runOperationWithBoundaries,
} from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { ColumnsSection } from './ColumnsSection';
import { CommitAlert } from './CommitAlert';
import { CustomChartNotice } from './CustomChartNotice';
import { GeographyPicker } from './GeographyPicker';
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
  const project = commands.state.history.present;
  const inputSpec = columnInputSpec(project);
  const profile = profileColumns(inputSpec);
  const assignment = readAssignment(spec, project.recipe);
  const commit = useCommitFailure(spec);
  const [choosingMap, setChoosingMap] = useState(false);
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
      <Gallery {...props} onChooseMap={() => setChoosingMap(true)} />
      <GeographyPicker
        isOpen={choosingMap}
        onClose={() => setChoosingMap(false)}
        project={project}
        current={choroplethSet(project)}
        onChosen={(id, columns) => chooseGeography(commands.commandDeps, id, columns)}
      />
      <CommitAlert
        failure={commit.failure}
        onApplied={commit.clear}
        onRefused={(message) => commit.attempt(() => ({ ok: false, reason: 'refused', message }))}
      />
    </div>
  );
}

/** The bundled set a choropleth draws on, or undefined for any other chart. */
function choroplethSet(project: StudioProject): BundledGeographyId | undefined {
  const source = project.geography?.source;
  if (deriveChartType(project.spec) !== 'choropleth' || source?.kind !== 'bundled') return;
  return source.id;
}

/**
 * Makes the chart a choropleth on set `id`, or moves a choropleth to `id`, then matches places by
 * `columns` when the author chose them in the picker. Each step loads what it needs first.
 * A choropleth already on `id` with no columns chosen changes nothing and resolves `dropped`.
 * @throws Never.
 */
async function chooseGeography(
  deps: CommandDeps,
  id: BundledGeographyId,
  columns: string[] | undefined,
): Promise<BoundaryRun> {
  const current = choroplethSet(deps.getState().history.present);
  const call: OperationCall | undefined =
    current === undefined
      ? { name: 'chartType.choose', input: { type: 'choropleth', geography: id } }
      : current === id
        ? undefined
        : { name: 'map.setGeography', input: { id } };
  if (call) {
    const run = await runOperationWithBoundaries(deps, call);
    if (run.status !== 'applied' || columns === undefined) return run;
  }
  if (columns === undefined) return { status: 'dropped' };
  const matched = deps.getState().history.present.geography?.match?.columns;
  if (matched?.join('\n') === columns.join('\n')) return { status: 'applied' };
  return runOperationWithBoundaries(deps, { name: 'map.setMatchColumns', input: { columns } });
}
