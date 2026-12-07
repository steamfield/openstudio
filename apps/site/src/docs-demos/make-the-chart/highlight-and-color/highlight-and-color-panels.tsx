/** Small Colors inspector built from the shared editor lookalikes. */
import {
  CheckRow,
  InertControl,
  InspectorPanel,
  SegmentedRow,
  SelectRow,
  Tabs,
  useTabIds,
  WalkthroughHistoryButton,
} from '../../../demo';
import { VISUALIZE_TABS } from './highlight-and-color';
import type { colorsOf } from './highlight-and-color-project';
import type { HighlightUi, TabId } from './highlight-and-color-ui';

type Props = {
  ui: HighlightUi;
  colors: ReturnType<typeof colorsOf>;
  undo: string | null;
  onUndo: () => void;
  onTab: (tab: TabId) => void;
  onToggle: () => void;
  onHighlight: (values: string[]) => void;
  onPalette: (scheme: string) => void;
  onClear: () => void;
};
const PALETTES = [
  { value: 'theme', label: 'Theme' },
  { value: 'teal', label: 'Teals' },
];

export function HighlightPanel({
  ui,
  colors,
  undo,
  onUndo,
  onTab,
  onToggle,
  onHighlight,
  onPalette,
  onClear,
}: Props) {
  const ids = useTabIds<TabId>();
  const { series, highlighted, palette } = colors;
  const summary =
    highlighted.length === 1
      ? `${highlighted[0]} highlighted`
      : highlighted.length
        ? `${highlighted.length} highlighted`
        : `Series, ${palette === 'teal' ? 'Teals' : 'theme'} palette`;
  return (
    <InspectorPanel title="Editor">
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={undo} onUndo={onUndo} />
      </div>
      <Tabs
        tabs={VISUALIZE_TABS}
        inertTabs={['chart-type', 'annotate', 'layout']}
        selected={ui.tab}
        onSelect={onTab}
        label="Visualize"
        ids={ids}
        className="demo-tabs gap-x-4"
        tabClassName="demo-tab text-label aria-disabled:cursor-default"
      />
      <div role="tabpanel" id={ids.panel(ui.tab)} aria-labelledby={ids.tab(ui.tab)}>
        {ui.tab === 'refine' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                className="walkthrough-section text-label"
                aria-expanded={ui.colorsOpen}
                onClick={onToggle}
              >
                Colors <span className="demo-hint text-label">{summary}</span>
              </button>
              {ui.selected ? (
                <button
                  type="button"
                  className="text-muted size-icon shrink-0"
                  aria-label="Clear the selection"
                  title="Clear the selection"
                  onClick={onClear}
                >
                  <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
                    <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
                  </svg>
                </button>
              ) : null}
            </div>
            {ui.colorsOpen ? (
              <>
                <SegmentedRow
                  framed
                  legend="Color mode"
                  options={[
                    { value: 'normal', label: 'Series' },
                    { value: 'highlight', label: 'Highlight' },
                  ]}
                  value={highlighted.length ? 'highlight' : 'normal'}
                  onChange={(mode) => onHighlight(mode === 'highlight' ? series.slice(0, 1) : [])}
                />
                {!highlighted.length ? (
                  <SelectRow
                    label="Palette"
                    options={PALETTES}
                    value={palette}
                    onChange={onPalette}
                  />
                ) : null}
                <div className="grid">
                  {series.map((name) => {
                    const color =
                      colors.colors.find((entry) => entry.name === name)?.color ?? '#808080';
                    return (
                      <fieldset
                        key={name}
                        aria-label={`${name} series`}
                        aria-current={ui.selected === name ? 'true' : undefined}
                        className={
                          ui.selected === name || highlighted.includes(name)
                            ? 'border-accent bg-panel flex items-center justify-between gap-2 border-l-2 px-2'
                            : 'flex items-center justify-between gap-2 border-l-2 border-transparent px-2'
                        }
                      >
                        {highlighted.length ? (
                          <CheckRow
                            className="demo-check min-w-0 flex-1 text-caption"
                            series={name}
                            checked={highlighted.includes(name)}
                            onChange={(checked) =>
                              onHighlight(
                                series.filter((entry) =>
                                  entry === name ? checked : highlighted.includes(entry),
                                ),
                              )
                            }
                          />
                        ) : (
                          <p className="demo-label min-w-0 flex-1">{name}</p>
                        )}
                        {!highlighted.length || highlighted.includes(name) ? (
                          <InertControl>
                            {(props) => (
                              <label className="flex items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="border-line-control size-5 shrink-0 border"
                                  style={{ backgroundColor: color }}
                                />
                                <input
                                  {...props}
                                  aria-label={`${name} color`}
                                  className="border-line-control bg-canvas text-ink h-control w-20 rounded-xs border px-2 text-label font-mono"
                                  disabled
                                  value={color.toLowerCase()}
                                  readOnly
                                />
                              </label>
                            )}
                          </InertControl>
                        ) : (
                          <span
                            role="img"
                            aria-label={`${name} is muted`}
                            className="border-line-control bg-muted size-5 shrink-0 rounded-xs border"
                          />
                        )}
                      </fieldset>
                    );
                  })}
                </div>
                {highlighted.length ? (
                  <p className="demo-hint">
                    Ticked series keep their color and the rest are drawn in gray.
                  </p>
                ) : null}
              </>
            ) : null}
          </>
        ) : (
          <p className="demo-hint">Open Refine to change the chart’s colors.</p>
        )}
      </div>
    </InspectorPanel>
  );
}
