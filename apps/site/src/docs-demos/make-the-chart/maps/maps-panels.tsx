/**
 * The maps walkthrough's editor-look panel: the step links, Undo, the Chart type and Refine tabs,
 * the Tables and maps gallery, the geography picker and the choropleth's Refine sections. Edits
 * belong to the hook; the panel only reports presses.
 */
import {
  InertControl,
  InspectorPanel,
  Tabs,
  TypeGrid,
  useTabIds,
  WalkthroughHistoryButton,
} from '../../../demo';
import type { GalleryTypeId } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { GeographyPicker } from './maps-picker';
import { mapOf } from './maps-project';
import { MapRefine } from './maps-refine';
import type { MapsUi } from './maps-ui';

const TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
] as const;

const TILES = [
  { id: 'table', name: 'Table' },
  { id: 'choropleth', name: 'Choropleth map' },
  { id: 'symbolMap', name: 'Symbol map' },
] as const;

/** What the panel asks the hook to do. */
export type MapsPanelActions = {
  onUi: (ui: MapsUi) => void;
  onUndo: () => void;
  /** A gallery tile was pressed; Choropleth map opens the picker, Table changes the chart. */
  onTile: (id: GalleryTypeId) => void;
  onUseStates: () => void;
  onUseMeant: () => void;
  onMode: (mode: 'continuous' | 'stepped') => void;
};

function StepLinks() {
  return (
    <nav aria-label="Steps" className="demo-tabs">
      {['Data', 'Visualize', 'Publish'].map((name) => (
        <InertControl key={name}>
          {(props) => (
            <a
              {...props}
              href={`/app/#/${name.toLowerCase()}`}
              aria-current={name === 'Visualize' ? 'step' : undefined}
            >
              {name}
            </a>
          )}
        </InertControl>
      ))}
    </nav>
  );
}

/** The panel for `project` in `ui`, with `undo` as the Undo button's description. */
export function MapsPanel({
  project,
  ui,
  undo,
  pickerCount,
  actions,
}: {
  project: StudioProject;
  ui: MapsUi;
  undo: string | null;
  /** The US states row's count in the picker, null while the boundaries load. */
  pickerCount: string | null;
  actions: MapsPanelActions;
}) {
  const ids = useTabIds<MapsUi['tab']>();
  const map = mapOf(project);
  const current = map ? 'choropleth' : 'table';
  return (
    <InspectorPanel title="Editor">
      <StepLinks />
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={undo} onUndo={actions.onUndo} />
      </div>
      <Tabs
        tabs={TABS}
        selected={ui.tab}
        onSelect={(tab) => actions.onUi({ tab, picker: false })}
        label="Visualize"
        ids={ids}
        className="demo-tabs"
        tabClassName="desk-tab"
      />
      {/* The tabpanel scrolls, as the editor's inspector does, so a step can scroll Color into view. */}
      <div
        key={ui.tab}
        role="tabpanel"
        id={ids.panel(ui.tab)}
        aria-labelledby={ids.tab(ui.tab)}
        className="max-h-[360px] overflow-auto"
        style={{ overflowAnchor: 'none' }}
      >
        {ui.tab === 'refine' ? (
          map ? (
            <MapRefine map={map} onUseMeant={actions.onUseMeant} onMode={actions.onMode} />
          ) : null
        ) : ui.picker ? (
          <GeographyPicker
            count={pickerCount}
            onUse={actions.onUseStates}
            onCancel={() => actions.onUi({ ...ui, picker: false })}
          />
        ) : (
          <>
            <h3>Tables and maps</h3>
            <TypeGrid
              label="Tables and maps"
              tiles={TILES}
              selected={current}
              onSelect={actions.onTile}
            />
          </>
        )}
      </div>
    </InspectorPanel>
  );
}
