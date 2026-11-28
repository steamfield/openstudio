import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { JSX } from 'react';
import { DataEditor } from '../../DataEditor';
import { useEditor } from '../../editor/EditorProvider';
import type { DataView as DataViewName } from '../../editor/state';
import { PreparationPanel } from '../../PreparationPanel';
import { PreparedTable } from '../../PreparedTable';
import { Button, Segmented, type SegmentedOption } from '../../ui';
import { StepFooter } from '../StepFooter';
import { SampleList } from './SampleList';

/**
 * Lane a. The Data step's body, as the Data mock: from `lg` up two columns, a
 * main column with {@link DataToolbar} over {@link DataGrid} (source view) or
 * {@link PreparedRows} (prepared view), and an aside "Recipe and samples" behind
 * a `line-strong` left rule holding Section "Recipe" ({@link Recipe}, keyed by
 * `JSON.stringify(project.preparation)`), Section "Samples" ({@link SampleList})
 * and `<StepFooter/>` last. Below `lg` everything stacks. Every change to the
 * document goes through the editor's commands.
 *
 * Interim: the phase 2 body with the legacy panels inside `data-legacy`, and the
 * footer appended. Its Undo and Redo buttons stay until DataToolbar carries them.
 */

const DATA_VIEW_OPTIONS: readonly SegmentedOption<DataViewName>[] = [
  { value: 'source', label: 'Source data' },
  { value: 'prepared', label: 'Prepared data' },
];

const CSV_TYPE = 'text/csv';

/** The Data step: import, samples, preparation, the data view and its downloads. */
export function DataStep(): JSX.Element {
  const { state, dispatch, spec, prepare, editSource, saveFile, canUndo, canRedo, undo, redo } =
    useEditor();
  const project = state.history.present;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onPress={() => dispatch({ type: 'dialogOpened', dialog: 'import' })}>
          Import data
        </Button>
        <Button
          variant="ghost"
          icon="undo"
          aria-label="Undo"
          isDisabled={!canUndo}
          onPress={undo}
        />
        <Button
          variant="ghost"
          icon="redo"
          aria-label="Redo"
          isDisabled={!canRedo}
          onPress={redo}
        />
      </div>
      <SampleList />
      <div data-legacy>
        <PreparationPanel
          key={JSON.stringify(project.preparation)}
          project={project}
          onApply={prepare}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label="Data view"
          options={DATA_VIEW_OPTIONS}
          value={state.dataView}
          onChange={(view) => dispatch({ type: 'dataViewChanged', view })}
        />
        <Button onPress={() => saveFile(exportCSV(project.source), 'source.csv', CSV_TYPE)}>
          Download source CSV
        </Button>
        <Button onPress={() => saveFile(exportCSV(spec.data), 'plotted.csv', CSV_TYPE)}>
          Download plotted CSV
        </Button>
      </div>
      <div data-legacy className="min-w-0">
        {state.dataView === 'source' ? (
          <DataEditor data={project.source} fields={project.sourceFields} onChange={editSource} />
        ) : (
          <PreparedTable spec={spec} />
        )}
      </div>
      <StepFooter />
    </div>
  );
}
