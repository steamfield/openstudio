/** The Data step's import, history, view and download controls. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { HistoryButtons } from '../../editor/HistoryButtons';
import type { DataView as DataViewName } from '../../editor/state/state';
import { Button, Icon, Menu, type MenuSection, Segmented, type SegmentedOption } from '../../ui';
import { gridColumns } from './grid';

const DATA_VIEW_OPTIONS: readonly SegmentedOption<DataViewName>[] = [
  { value: 'source', label: 'Source data' },
  { value: 'prepared', label: 'Prepared data' },
];

const CSV_TYPE = 'text/csv';
const JSON_TYPE = 'application/json';

/** The Download menu: the source or the plotted (prepared) rows, as CSV or JSON. */
function downloadSections(
  source: DataRow[],
  plotted: DataRow[],
  saveFile: (contents: string, name: string, type: string) => void,
): MenuSection[] {
  const formats = (label: string, rows: DataRow[], file: string) => ({
    id: file,
    items: [
      {
        id: `${file}-csv`,
        label: `${label} as CSV`,
        meta: `${file}.csv`,
        onAction: () => saveFile(exportCSV(rows), `${file}.csv`, CSV_TYPE),
      },
      {
        id: `${file}-json`,
        label: `${label} as JSON`,
        meta: `${file}.json`,
        onAction: () => saveFile(JSON.stringify(rows, null, 2), `${file}.json`, JSON_TYPE),
      },
    ],
  });
  return [formats('Source data', source, 'source'), formats('Prepared data', plotted, 'prepared')];
}

/** Import, history, data views and download; while waiting, omit data controls and inactive history. */
export function DataToolbar({ waiting }: { waiting: boolean }): JSX.Element {
  const { state, dispatch, spec, saveFile, undoLabel, redoLabel } = useEditor();
  const { source, sourceFields } = state.history.present;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
      <Button
        variant="secondary"
        onPress={() => dispatch({ type: 'dialogOpened', dialog: 'import' })}
      >
        Import data
      </Button>
      {(!waiting || undoLabel !== null || redoLabel !== null) && (
        <div className="flex items-center gap-1">
          <HistoryButtons />
        </div>
      )}
      {!waiting && (
        <>
          <span className="type-caption text-muted">
            {source.length} rows, {gridColumns(source, sourceFields).length} columns
          </span>
          <Segmented
            label="Data view"
            options={DATA_VIEW_OPTIONS}
            value={state.dataView}
            onChange={(view) => dispatch({ type: 'dataViewChanged', view })}
          />
          <Menu
            label="Download"
            trigger={
              <Button>
                Download
                <Icon name="caret-down" />
              </Button>
            }
            sections={downloadSections(source, spec.data, saveFile)}
          />
        </>
      )}
    </div>
  );
}
