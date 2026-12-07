import type { MouseEvent } from 'react';
import { Dropzone, InspectorPanel, SheetPicker } from '../../../demo';
import type { StudioProject } from '../../../lib/studio-demo';
import { SHEETS } from './upload-a-file';
import type { UploadFileUi } from './upload-a-file-ui';

export type UploadFilePanelProps = {
  ui: UploadFileUi;
  project: StudioProject;
  notice: string | null;
  undoLabel: string | null;
  onUndo: () => void;
  onScreen: (screen: UploadFileUi['screen']) => void;
  onChooseFile: () => void;
  onOwnFile: (file: File) => void;
  onSheet: (name: string) => void;
  onImport: (name: string) => void;
  onCancel: () => void;
};

const screenHref = (screen: UploadFileUi['screen']) => `/app/#/${screen}`;

export function UploadFilePanel(props: UploadFilePanelProps) {
  const { ui, project } = props;
  const columns = Object.keys(project.sourceFields ?? {}).filter(
    (key) => key !== project.sourceKey,
  );
  const follow = (screen: UploadFileUi['screen']) => (event: MouseEvent) => {
    event.preventDefault();
    props.onScreen(screen);
  };
  return (
    <InspectorPanel title="Editor">
      <a href={screenHref('new')} onClick={follow('new')}>
        New chart
      </a>
      {ui.screen === 'new' ? (
        <>
          <h3>New chart</h3>
          {ui.picker ? (
            <SheetPicker
              sheets={SHEETS}
              chosen={ui.sheet}
              onChange={props.onSheet}
              onChoose={props.onImport}
              onCancel={props.onCancel}
            />
          ) : (
            <Dropzone onChoose={props.onChooseFile} onFile={props.onOwnFile} />
          )}
        </>
      ) : (
        <>
          <nav aria-label="Steps" className="demo-tabs">
            {(['data', 'visualize'] as const).map((screen) => (
              <a
                key={screen}
                href={`/app/#/${screen}`}
                aria-current={ui.screen === screen ? 'step' : undefined}
                onClick={follow(screen)}
              >
                {screen === 'data' ? 'Data' : 'Visualize'}
              </a>
            ))}
          </nav>
          <button
            type="button"
            className="demo-undo"
            aria-label="Undo"
            aria-description={props.undoLabel ?? 'Nothing to undo'}
            disabled={!props.undoLabel}
            onClick={props.onUndo}
          >
            {props.undoLabel ? `Undo: ${props.undoLabel}` : 'Nothing to undo'}
          </button>
          {ui.screen === 'data' ? (
            <>
              <p className="demo-hint">
                {project.source.length} rows, {columns.length} columns
              </p>
              <table aria-label="Imported data" className="w-full text-left text-caption">
                <thead>
                  <tr>
                    <th scope="col">Row</th>
                    {columns.map((name) => (
                      <th scope="col" key={name}>
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {project.source.map((row, index) => (
                    <tr key={String(row[project.sourceKey ?? '_rowId'])}>
                      <th scope="row">{index + 1}</th>
                      {columns.map((name) => (
                        <td key={name}>{String(row[name] ?? '')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="demo-hint">
              Your chart uses Month along the bottom and Trips up the side.
            </p>
          )}
        </>
      )}
      {props.notice ? <p role="alert">{props.notice}</p> : null}
    </InspectorPanel>
  );
}
