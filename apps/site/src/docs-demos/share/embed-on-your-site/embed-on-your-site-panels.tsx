import { EmbedPanel, InspectorPanel, WalkthroughHistoryButton } from '../../../demo';
import type { StudioProject } from '../../../lib/studio-demo';
import { embedSlug, imageTitle } from '../../../lib/studio-embed';
import type { Ui } from './embed-on-your-site-ui';
export function Panel({
  ui,
  project,
  height,
  onUi,
  selected,
  onData,
  undo,
}: {
  ui: Ui;
  project: StudioProject;
  height: number;
  onUi: (ui: Ui) => void;
  selected: readonly string[];
  onData: (columns: string[]) => void;
  undo: { label: string | null; onPress: () => void };
}) {
  return (
    <InspectorPanel title="Editor">
      <a href="/app/" className="demo-brand" onClick={(event) => event.preventDefault()}>
        OpenStudio
      </a>
      <nav aria-label="Steps" className="demo-tabs">
        {['Data', 'Visualize', 'Publish'].map((name) => (
          <a
            href={`/app/#/${name.toLowerCase()}`}
            className="demo-tab"
            key={name}
            aria-current={name === 'Publish' ? 'step' : undefined}
            aria-disabled={name !== 'Publish' || undefined}
            title={name !== 'Publish' ? 'Try this in the editor.' : undefined}
            onClick={(event) => event.preventDefault()}
          >
            {name}
          </a>
        ))}
      </nav>
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={undo.label} onUndo={undo.onPress} />
      </div>
      <EmbedPanel
        slug={embedSlug(project)}
        title={imageTitle(project)}
        height={height}
        address={ui.address}
        code={ui.code}
        columns={['Year', 'Trips']}
        selected={selected}
        onAddress={(address) => onUi({ ...ui, address })}
        onCode={(code) => onUi({ ...ui, code })}
        onData={onData}
      />
    </InspectorPanel>
  );
}
