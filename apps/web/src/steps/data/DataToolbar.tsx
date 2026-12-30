/** The Data step's import, history, view and download controls. */

import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { counted } from '@openstudio/core/geography/wording';
import type { StudioProject } from '@openstudio/core/project';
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

/** CSV takes its headings from the first row. JSON keeps even sparse fields. */
function fileDetail(project: StudioProject, prepared: boolean, format: PreparedFormat) {
  const rows = prepared ? project.spec.data : project.source;
  const fields = prepared ? project.spec.fields : project.sourceFields;
  const present = (name: string) =>
    format === 'csv'
      ? Object.hasOwn(rows[0] ?? {}, name)
      : rows.some((row) => Object.hasOwn(row, name));
  const hidden = Object.entries(project.columns ?? {})
    .filter(([name, column]) => column.hidden && present(name))
    .map(([name]) => name);
  const ids = Object.entries(fields ?? {})
    .filter(([name, field]) => field.role === 'identity' && present(name))
    .map(([name]) => name);
  const details = [
    hidden.length && `hidden columns (${hidden.join(', ')})`,
    ids.length && `generated row IDs (${ids.join(', ')})`,
  ].filter(Boolean);
  return details.length ? `Includes ${details.join(' and ')}.` : undefined;
}

/**
 * The Download menu: the source or the prepared rows, as CSV or JSON. The prepared rows are
 * disabled while a broken recipe leaves the previous rows in place; the source stays available.
 */
function downloadSections(
  project: StudioProject,
  openPublishedData: () => void,
  saveFile: (contents: string, name: string, type: string) => void,
  downloadPrepared: (format: PreparedFormat) => void,
  stale: boolean,
): MenuSection[] {
  const { source } = project;
  return [
    {
      id: 'source',
      title: 'Working files',
      items: [
        {
          id: 'source-csv',
          label: 'Source data as CSV',
          meta: 'source.csv',
          detail: fileDetail(project, false, 'csv'),
          onAction: () => saveFile(exportCSV(source), 'source.csv', CSV_TYPE),
        },
        {
          id: 'source-json',
          label: 'Source data as JSON',
          meta: 'source.json',
          detail: fileDetail(project, false, 'json'),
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
        detail: stale ? undefined : fileDetail(project, true, format),
        isDisabled: stale,
        onAction: () => downloadPrepared(format),
      })),
    },
    {
      id: 'readers',
      items: [
        {
          id: 'published',
          label: 'Published data as CSV',
          detail: 'Clean CSV of the columns readers receive, without generated row IDs.',
          onAction: openPublishedData,
        },
      ],
    },
  ];
}

/** Import, history, data views and download; while waiting, omit data controls and inactive history. */
export function DataToolbar({
  waiting,
  openPublishedData,
}: {
  waiting: boolean;
  openPublishedData(): void;
}): JSX.Element {
  const { state, dispatch, saveFile, downloadPrepared, stalePreparation, undoLabel, redoLabel } =
    useEditor();
  const { source, sourceFields } = state.history.present;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
      <Button
        variant="secondary"
        onPress={() =>
          dispatch({ type: 'dialogOpened', dialog: 'import', importDraft: waiting ? '' : null })
        }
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
            {counted(source.length, 'row')},{' '}
            {counted(gridColumns(source, sourceFields).length, 'column')}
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
              state.history.present,
              openPublishedData,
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
