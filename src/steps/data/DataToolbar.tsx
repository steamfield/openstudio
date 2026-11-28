import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import type { DataView as DataViewName } from '../../editor/state';
import { Button, Segmented, type SegmentedOption } from '../../ui';
import { gridColumns } from './grid';

const DATA_VIEW_OPTIONS: readonly SegmentedOption<DataViewName>[] = [
  { value: 'source', label: 'Source data' },
  { value: 'prepared', label: 'Prepared data' },
];

const CSV_TYPE = 'text/csv';

/** Import, undo and redo, switch data views, and download the source or plotted rows. */
export function DataToolbar(): JSX.Element {
  const { state, dispatch, spec, saveFile, canUndo, canRedo, undo, redo } = useEditor();
  const { source, sourceFields } = state.history.present;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
      <Button
        variant="secondary"
        onPress={() => dispatch({ type: 'dialogOpened', dialog: 'import' })}
      >
        Import data
      </Button>
      <div className="flex items-center gap-1">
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
      <span className="type-caption text-muted">
        {source.length} rows, {gridColumns(source, sourceFields).length} fields
      </span>
      <Segmented
        label="Data view"
        options={DATA_VIEW_OPTIONS}
        value={state.dataView}
        onChange={(view) => dispatch({ type: 'dataViewChanged', view })}
      />
      <Button onPress={() => saveFile(exportCSV(source), 'source.csv', CSV_TYPE)}>
        Download source CSV
      </Button>
      <Button onPress={() => saveFile(exportCSV(spec.data), 'plotted.csv', CSV_TYPE)}>
        Download plotted CSV
      </Button>
    </div>
  );
}
