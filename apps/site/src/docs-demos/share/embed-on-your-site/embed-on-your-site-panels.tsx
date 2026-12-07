import { EmbedPanel, InspectorPanel, WalkthroughHistoryButton } from '../../../demo';
import type { Ui } from './embed-on-your-site-ui';
export function Panel({
  ui,
  onUi,
  selected,
  onData,
  undo,
}: {
  ui: Ui;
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
