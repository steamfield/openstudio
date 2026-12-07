import { useId } from 'react';
import { ImportDialog, InspectorPanel } from '../../../demo';
import { readPastedTable } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import type { PasteTableUi } from './paste-a-table-ui';

type Props = {
  ui: PasteTableUi;
  project: StudioProject;
  undoLabel: string | null;
  onUndo: () => void;
  onUi: (ui: PasteTableUi) => void;
  onSubmit: () => void;
  notice: string | null;
};
export function PasteTablePanel({ ui, project, undoLabel, onUndo, onUi, onSubmit, notice }: Props) {
  const description = useId();
  const reading = readPastedTable(ui.pasted);
  const fields = Object.keys(project.sourceFields ?? {}).filter(
    (field) => project.sourceFields?.[field]?.role !== 'identity',
  );
  return (
    <InspectorPanel title="Editor">
      <nav aria-label="Steps" className="demo-tabs">
        {(['data', 'visualize'] as const).map((step) => (
          <a
            key={step}
            href={`/app/#/${step}`}
            aria-current={ui.step === step ? 'step' : undefined}
            onClick={(event) => {
              event.preventDefault();
              onUi({ ...ui, step });
            }}
          >
            {step === 'data' ? 'Data' : 'Visualize'}
          </a>
        ))}
      </nav>
      <div className="walkthrough-toolbar">
        <span id={description} className="sr-only">
          {undoLabel ?? 'Nothing to undo'}
        </span>
        <button
          type="button"
          className="walkthrough-history-button"
          aria-label="Undo"
          aria-describedby={description}
          title={
            undoLabel
              ? `Undo: ${undoLabel[0].toLowerCase()}${undoLabel.slice(1)}`
              : 'Nothing to undo'
          }
          disabled={!undoLabel}
          onClick={onUndo}
        >
          <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
            <path d="M224,128a96,96,0,0,1-94.71,96H128A95.38,95.38,0,0,1,62.1,197.8a8,8,0,0,1,11-11.63A80,80,0,1,0,71.43,71.39a3.07,3.07,0,0,1-.26.25L44.59,96H72a8,8,0,0,1,0,16H24a8,8,0,0,1-8-8V56a8,8,0,0,1,16,0V85.8L60.25,60A96,96,0,0,1,224,128Z" />
          </svg>
        </button>
        {ui.step === 'data' && !ui.open ? (
          <button type="button" className="demo-option" onClick={() => onUi({ ...ui, open: true })}>
            Import data
          </button>
        ) : null}
      </div>
      {ui.open ? (
        <ImportDialog
          text={ui.pasted}
          mode={ui.mode}
          fields={fields}
          columns={reading.ok ? reading.columns.map(({ field }) => field) : []}
          mapping={ui.mapping}
          onText={(pasted) => onUi({ ...ui, pasted })}
          onMode={(mode) => onUi({ ...ui, mode, mapping: {} })}
          onMapping={(field, column) =>
            onUi({ ...ui, mapping: { ...ui.mapping, [field]: column } })
          }
          onSubmit={onSubmit}
          onClose={() => onUi({ ...ui, open: false })}
          error={notice}
        />
      ) : null}
      {ui.step === 'data' && !ui.open ? (
        <>
          <p className="demo-hint">
            {project.source.length} rows, {fields.length} columns
          </p>
          <table aria-label="Data preview" className="w-full text-left text-caption">
            <thead>
              <tr>
                {fields.map((field) => (
                  <th key={field} className="border-line border-b px-1 py-1 font-semibold">
                    {field}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {project.source.map((row, index) => (
                <tr key={String(row[project.sourceKey ?? '_rowId'] ?? index)}>
                  {fields.map((field) => (
                    <td key={field} className="border-line border-b px-1 py-1">
                      {String(row[field] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : ui.step === 'visualize' ? (
        <p className="demo-hint">Your title and highlight stay with the chart.</p>
      ) : null}
      {!ui.open && notice ? <p role="alert">{notice}</p> : null}
    </InspectorPanel>
  );
}
