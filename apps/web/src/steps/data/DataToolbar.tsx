/** The Data step's import, history, view and download controls. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import type { JSX } from 'react';
import type { PreparedFormat } from '../../editor/commands/prepared-download';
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

/**
 * The Download menu: the source or the prepared rows, as CSV or JSON. The prepared rows are
 * disabled while a broken recipe leaves the previous rows in place; the source stays available.
 */
function downloadSections(
  source: DataRow[],
  saveFile: (contents: string, name: string, type: string) => void,
  downloadPrepared: (format: PreparedFormat) => void,
  stale: boolean,
): MenuSection[] {
  return [
    {
      id: 'source',
      items: [
        {
          id: 'source-csv',
          label: 'Source data as CSV',
          meta: 'source.csv',
          onAction: () => saveFile(exportCSV(source), 'source.csv', CSV_TYPE),
        },
        {
          id: 'source-json',
          label: 'Source data as JSON',
          meta: 'source.json',
          onAction: () => saveFile(JSON.stringify(source, null, 2), 'source.json', JSON_TYPE),
        },
      ],
    },
    {
      id: 'prepared',
      items: (['csv', 'json'] as const).map((format) => ({
        id: `prepared-${format}`,
        label: `Prepared data as ${format.toUpperCase()}`,
        meta: `prepared.${format}`,
        isDisabled: stale,
        onAction: () => downloadPrepared(format),
      })),
    },
  ];
}

/** Import, history, data views and download; while waiting, omit data controls and inactive history. */
export function DataToolbar({ waiting }: { waiting: boolean }): JSX.Element {
  const { state, dispatch, saveFile, downloadPrepared, stalePreparation, undoLabel, redoLabel } =
    useEditor();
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
            sections={downloadSections(
              source,
              saveFile,
              downloadPrepared,
              stalePreparation !== undefined,
            )}
          />
        </>
      )}
    </div>
  );
}
