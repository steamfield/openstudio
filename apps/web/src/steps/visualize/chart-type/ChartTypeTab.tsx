/**
 * Wires the Chart type tab's sections to one refusal state, and the map tiles to the geography
 * picker and the upload dialog it opens.
 */

import { deriveChartType } from '@openstudio/core/chart-type';
import { profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import type { Coordinates } from '@openstudio/core/chart-types/symbol-map';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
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
import { useTypeChange } from './TypeChange';
import { Gallery } from './TypeGallery';
import { UploadBoundaries } from './UploadBoundaries';
import { usePickerMemory } from './use-picker-memory';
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
  const [mapType, setMapType] = useState<UploadMapType>('choropleth');
  const [acknowledgedNotice, setAcknowledgedNotice] = useState<string>();
  const [dialog, setDialog] = useState<'picker' | 'upload' | undefined>();
  const change = useTypeChange(commit, (type, notice) => {
    setAcknowledgedNotice(notice);
    setMapType(type);
    setDialog('picker');
  });
  const memory = usePickerMemory();
  const close = () => {
    setDialog(undefined);
    memory.forget();
  };
  const props = { spec, profile, commands, commit };
  return (
    <div className="grid">
      <CustomChartNotice />
      <ColumnsSection {...props} assignment={assignment} />
      <Suggestions
        {...props}
        propose={change.propose}
        inputSpec={inputSpec}
        assignment={assignment}
        question={commands.state.question ?? undefined}
      />
      <Gallery {...props} propose={change.propose} />
      {change.dialog}
      <GeographyPicker
        isOpen={dialog === 'picker'}
        onClose={close}
        project={project}
        type={mapType}
        current={mapSet(project, mapType)}
        onChosen={(id, choice, signal) =>
          chooseGeography(commands.commandDeps, mapType, id, choice, signal, acknowledgedNotice)
        }
        onUpload={() => setDialog('upload')}
        onTypeChange={setMapType}
        memory={memory}
      />
      <UploadBoundaries
        isOpen={dialog === 'upload'}
        project={project}
        type={mapType}
        onBack={() => setDialog('picker')}
        onClose={close}
      />
      <CommitAlert
        failure={commit.failure}
        onApplied={commit.clear}
        onRefused={(message) => commit.attempt(() => ({ ok: false, reason: 'refused', message }))}
      />
    </div>
  );
}

/** The bundled set a map of `type` draws on, or undefined for any other chart. */
function mapSet(project: StudioProject, type: UploadMapType): BundledGeographyId | undefined {
  const source = project.geography?.source;
  if (deriveChartType(project.spec) !== type || source?.kind !== 'bundled') return;
  return source.id;
}

/**
 * Makes the chart a map of `type` on set `id`, or moves a map of that type to `id`, matching
 * places by `choice.columns`, or placing symbols by `choice.coordinates`, in the same undo step
 * when the author chose them in the picker; the set loads first. A map of `type` already on `id`
 * only rematches or replaces its symbols, and with nothing new changes nothing and resolves
 * `dropped`. Aborting `signal` while the set loads drops the press.
 * @throws Never.
 */
function chooseGeography(
  deps: CommandDeps,
  type: UploadMapType,
  id: BundledGeographyId,
  { columns, coordinates }: { columns?: string[]; coordinates?: Coordinates },
  signal: AbortSignal | undefined,
  acknowledgedNotice?: string,
): Promise<BoundaryRun> {
  const current = mapSet(deps.getState().history.present, type);
  const rematch: OperationCall[] = columns
    ? [{ name: 'map.setMatchColumns', input: { columns } }]
    : coordinates && current !== undefined
      ? [{ name: 'map.setSymbols', input: { place: 'coordinates', ...coordinates } }]
      : [];
  if (current !== id) {
    const call: OperationCall =
      current === undefined
        ? {
            name: 'chartType.choose',
            input: { type, geography: id, ...(coordinates ? { coordinates } : {}) },
          }
        : { name: 'map.setGeography', input: { id } };
    return runOperationWithBoundaries(deps, call, {
      signal,
      alsoApply: rematch,
      acknowledgedNotice,
    });
  }
  const matched = deps.getState().history.present.geography?.match?.columns;
  const [call] = rematch;
  if (!call || (!coordinates && matched?.join('\n') === columns?.join('\n')))
    return Promise.resolve({ status: 'dropped' });
  return runOperationWithBoundaries(deps, call, { signal });
}
