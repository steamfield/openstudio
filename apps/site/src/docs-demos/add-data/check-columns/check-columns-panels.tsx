/** W5 chrome. The rows and every type change belong to the hook's real project. */
import { useId } from 'react';
import { ColumnHeader, ColumnNotice, InertControl, InspectorPanel } from '../../../demo';
import type { FieldType } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { columnType, headerReading, valuesOf } from './check-columns-project';
import type { CheckColumnsUi } from './check-columns-ui';

const DATA_HREF = '/app/#/data';

export function CheckColumnsPanel({
  project,
  ui,
  undo,
  onUndo,
  onRead,
  onNumber,
  onData,
}: {
  project: StudioProject;
  ui: CheckColumnsUi;
  undo: string | null;
  onUndo: () => void;
  onRead: (type: FieldType) => void;
  onNumber: () => void;
  onData: () => void;
}) {
  const description = useId();
  const visitors = headerReading(project, 'Visitors');
  const nearMiss = visitors.type === 'text' ? visitors.reading.nearMiss : undefined;
  const unread = visitors.reading.unread[0];
  return (
    <InspectorPanel title="Editor">
      <nav aria-label="Steps" className="demo-segments">
        <a
          href={DATA_HREF}
          aria-current="step"
          className="demo-segment border-accent text-xs font-semibold text-ink"
          onClick={(event) => {
            event.preventDefault();
            onData();
          }}
        >
          Data
        </a>
        {['Visualize', 'Publish'].map((step) => (
          <InertControl key={step}>
            {(props) => (
              <a {...props} href={`/app/#/${step.toLowerCase()}`} className="demo-segment text-xs">
                {step}
              </a>
            )}
          </InertControl>
        ))}
      </nav>
      <span id={description} className="sr-only">
        {undo ?? 'Nothing to undo'}
      </span>
      <button
        type="button"
        aria-label="Undo"
        aria-describedby={description}
        title={undo ? `Undo: ${undo.charAt(0).toLowerCase()}${undo.slice(1)}` : 'Nothing to undo'}
        className="walkthrough-history-button"
        disabled={undo === null}
        onClick={onUndo}
      >
        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
          <path d="M224,128a96,96,0,0,1-94.71,96H128A95.38,95.38,0,0,1,62.1,197.8a8,8,0,0,1,11-11.63A80,80,0,1,0,71.43,71.39L44.59,96H72a8,8,0,0,1,0,16H24a8,8,0,0,1-8-8V56a8,8,0,0,1,16,0V85.8L60.25,60A96,96,0,0,1,224,128Z" />
        </svg>
      </button>
      {nearMiss && unread !== undefined && (
        <ColumnNotice
          column="Visitors"
          matched={nearMiss.matched}
          total={visitors.reading.total}
          row={unread + 1}
          value={visitors.texts[unread].trim()}
          onRead={onNumber}
        />
      )}
      <table aria-label="Data" className="w-full table-fixed border-collapse text-xs leading-4">
        <thead className="bg-panel">
          <tr className="border-b border-line-strong">
            <th scope="col">
              <ColumnHeader
                column="Year"
                {...headerReading(project, 'Year')}
                showCard={ui.card === 'Year'}
                onRead={onRead}
                readTypes={['number']}
              />
            </th>
            <th scope="col">
              <ColumnHeader
                column="Visitors"
                {...headerReading(project, 'Visitors')}
                showCard={ui.card === 'Visitors'}
              />
            </th>
          </tr>
        </thead>
        <tbody>
          {valuesOf(project, 'Year').map((value, index) => (
            <tr key={index} className="h-control border-b border-line">
              <td
                className={`border border-line px-3 ${columnType(project, 'Year') === 'number' ? 'text-right font-mono' : 'text-left'}`}
              >
                {value || ' '}
              </td>
              <td
                className={`border border-line px-3 ${columnType(project, 'Visitors') === 'number' ? 'text-right font-mono' : 'text-left'}`}
              >
                {valuesOf(project, 'Visitors')[index] || ' '}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </InspectorPanel>
  );
}
