import {
  InertControl,
  InspectorPanel,
  SegmentedRow,
  SelectRow,
  Tabs,
  ThemeList,
  useTabIds,
  WalkthroughHistoryButton,
} from '../../../demo';
import {
  builtInThemes,
  DARK_MODE_NAMES,
  DARK_MODES,
  type DarkModeSetting,
  LOCALE_NAMES,
} from '../../../lib/studio-themes';
import { TABS } from './use-a-theme';
import type { ThemeUi } from './use-a-theme-ui';

/** The editor's expanded Section head; the demo leaves these sections open. */
function SectionHeading({ title }: { title: string }) {
  return (
    <h3 className="demo-label border-line flex items-center gap-2 border-t pt-3 text-xs leading-4">
      <svg
        aria-hidden="true"
        className="size-icon text-muted"
        viewBox="0 0 256 256"
        fill="currentColor"
      >
        <path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z" />
      </svg>
      {title}
    </h3>
  );
}

export function ThemePanel({
  ui,
  state,
  undo,
  onUndo,
  onTab,
  onTheme,
  onMode,
  onLocale,
}: {
  ui: ThemeUi;
  state: { theme: string | null; mode: DarkModeSetting; locale: string };
  undo: string | null;
  onUndo: () => void;
  onTab: (tab: ThemeUi['tab']) => void;
  onTheme: (id: string) => void;
  onMode: (mode: DarkModeSetting) => void;
  onLocale: (locale: string) => void;
}) {
  const ids = useTabIds<ThemeUi['tab']>();
  return (
    <InspectorPanel title="Editor" compact>
      <nav aria-label="Steps" className="demo-tabs">
        <span aria-disabled="true" title="Try this in the editor.">
          Data
        </span>
        <a href="/app/" aria-current="step" onClick={(event) => event.preventDefault()}>
          Visualize
        </a>
        <span aria-disabled="true" title="Try this in the editor.">
          Publish
        </span>
      </nav>
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={undo} onUndo={onUndo} />
      </div>
      <Tabs
        tabs={TABS}
        selected={ui.tab}
        onSelect={onTab}
        label="Visualize"
        ids={ids}
        className="demo-tabs"
        tabClassName="demo-tab"
        compact
      />
      <div
        role="tabpanel"
        id={ids.panel(ui.tab)}
        aria-labelledby={ids.tab(ui.tab)}
        className="grid gap-2"
      >
        {ui.tab === 'layout' ? (
          <>
            <section className="grid gap-2">
              <SectionHeading title="Theme" />
              <ThemeList themes={builtInThemes} selected={state.theme} onSelect={onTheme} />
              <InertControl>
                {(props) => (
                  <a href="/app/#/themes" {...props} className="btn btn-sm justify-self-start">
                    Edit themes
                  </a>
                )}
              </InertControl>
            </section>
            <section className="grid gap-2">
              <SectionHeading title="Appearance" />
              <span className="text-xs text-ink-2">Dark mode</span>
              <SegmentedRow
                framed
                legend="Dark mode"
                options={DARK_MODES.map((value) => ({ value, label: DARK_MODE_NAMES[value] }))}
                value={state.mode}
                onChange={onMode}
              />
              <SelectRow
                truncate
                label="Motion"
                options={[{ value: 'off', label: 'Off' }]}
                value="off"
                onChange={() => {}}
                inert
              />
            </section>
            <section className="grid gap-2">
              <SectionHeading title="Output" />
              <SelectRow
                truncate
                label="Output locale"
                options={[
                  { value: 'theme-default', label: 'Theme default (English (United States))' },
                  ...Object.entries(LOCALE_NAMES).map(([value, label]) => ({ value, label })),
                ]}
                value={state.locale}
                onChange={onLocale}
              />
            </section>
          </>
        ) : (
          <p className="demo-hint">Try this in the editor.</p>
        )}
      </div>
    </InspectorPanel>
  );
}
