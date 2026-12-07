/**
 * W1's editor lookalike: the chart list, New chart's paste box, and the
 * editor's Data, Visualize and Publish steps with the Undo and Redo buttons. Built from
 * `src/demo/editor-look/`; the labels are the editor's (sources listed in
 * `first-chart.ts`). The island owns every state; these only render it.
 */
import { type MouseEvent, type ReactNode, useId } from 'react';
import {
  CheckRow,
  DraftField,
  InspectorPanel,
  PasteBox,
  RadioRow,
  Tabs,
  useTabIds,
} from '../../demo';
import { columnTypesSentence } from '../../landing/data';
import { EDITOR_STEPS, labels, VISUALIZE_TABS } from './first-chart';
import { sampleColumns } from './first-chart-project';
import type { FirstChartUi, ScreenId, TabId } from './first-chart-ui';
import { inEditor } from './first-chart-ui';

/** The editor's address for each screen; links never leave the page (`follow`). */
const HREFS: Record<ScreenId, string> = {
  charts: '/app/',
  new: '/app/#/new',
  data: '/app/#/data',
  visualize: '/app/#/visualize',
  publish: '/app/#/publish',
};

const TRY_IN_EDITOR = 'Try this in the editor.';

type HistoryName = 'Undo' | 'Redo';

/** The editor's undo and redo icons (apps/web/src/ui/Icon.tsx, Phosphor's arrow-counter-clockwise and arrow-clockwise). */
const HISTORY_ICONS: Record<HistoryName, string> = {
  Undo: 'M224,128a96,96,0,0,1-94.71,96H128A95.38,95.38,0,0,1,62.1,197.8a8,8,0,0,1,11-11.63A80,80,0,1,0,71.43,71.39a3.07,3.07,0,0,1-.26.25L44.59,96H72a8,8,0,0,1,0,16H24a8,8,0,0,1-8-8V56a8,8,0,0,1,16,0V85.8L60.25,60A96,96,0,0,1,224,128Z',
  Redo: 'M240,56v48a8,8,0,0,1-8,8H184a8,8,0,0,1,0-16H211.4L184.81,71.64l-.25-.24a80,80,0,1,0-1.67,114.78,8,8,0,0,1,11,11.63A95.44,95.44,0,0,1,128,224h-1.32A96,96,0,1,1,195.75,60L224,85.8V56a8,8,0,1,1,16,0Z',
};

/** The editor's history tooltip: "Undo: " or "Redo: " and the change with its first letter lowercased, or "Nothing to undo"/"Nothing to redo". */
export function historyTooltip(name: HistoryName, label: string | null): string {
  return label === null
    ? `Nothing to ${name.toLowerCase()}`
    : `${name}: ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
}

/**
 * The editor's Undo or Redo (apps/web/src/editor/HistoryButtons.tsx): an icon
 * button named for its action, described by the change it takes back or puts
 * back, with the tooltip showing while the pointer is on it or the demo
 * pointer presses it.
 */
function HistoryButton({ name, label, disabled, onPress }: HistoryControl & { name: HistoryName }) {
  const description = useId();
  const tooltip = historyTooltip(name, label);
  return (
    <span className="walkthrough-history">
      <span id={description} className="sr-only">
        {label ?? tooltip}
      </span>
      <button
        type="button"
        className="walkthrough-history-button"
        aria-label={name}
        aria-describedby={description}
        disabled={disabled}
        onClick={onPress}
      >
        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
          <path d={HISTORY_ICONS[name]} />
        </svg>
      </button>
      <span className="walkthrough-tooltip" aria-hidden="true">
        {tooltip}
      </span>
    </span>
  );
}

/** The top bar's brand link back to the chart list (apps/web/src/shared/Brand.tsx). */
function BrandLink({ onScreen }: Pick<FirstChartPanelProps, 'onScreen'>) {
  return (
    <ScreenLink screen="charts" onScreen={onScreen}>
      OpenStudio
    </ScreenLink>
  );
}

/** Undo or Redo's state: the label of its next step, null when there is none. */
export type HistoryControl = { label: string | null; disabled: boolean; onPress: () => void };

export type FirstChartPanelProps = {
  ui: FirstChartUi;
  title: {
    value: string;
    draft: string | null;
    onDraft: (text: string) => void;
    onCommit: () => void;
  };
  colors: { series: readonly string[]; highlighted: readonly string[] };
  /** A message under the paste box, such as why Create chart did nothing. */
  notice: string | null;
  undo: HistoryControl;
  redo: HistoryControl;
  onScreen: (screen: ScreenId) => void;
  onPaste: (text: string) => void;
  onCreate: () => void;
  onTab: (tab: TabId) => void;
  onToggleColors: () => void;
  onHighlight: (values: string[]) => void;
};

/** A link that shows another screen of the demo instead of following its href. */
function ScreenLink({
  screen,
  current,
  onScreen,
  children,
}: {
  screen: ScreenId;
  current?: boolean;
  onScreen: (screen: ScreenId) => void;
  children: ReactNode;
}) {
  return (
    <a
      href={HREFS[screen]}
      aria-current={current ? 'step' : undefined}
      onClick={(event: MouseEvent) => {
        event.preventDefault();
        onScreen(screen);
      }}
    >
      {children}
    </a>
  );
}

function ChartsScreen({ onScreen }: Pick<FirstChartPanelProps, 'onScreen'>) {
  return (
    <>
      <h3 className="demo-label">Charts</h3>
      <ScreenLink screen="new" onScreen={onScreen}>
        {labels.newChart}
      </ScreenLink>
    </>
  );
}

function NewChartScreen({
  ui,
  notice,
  onPaste,
  onCreate,
  onScreen,
}: Pick<FirstChartPanelProps, 'ui' | 'notice' | 'onPaste' | 'onCreate' | 'onScreen'>) {
  return (
    <>
      <BrandLink onScreen={onScreen} />
      <h3 className="demo-label">{labels.newChart}</h3>
      <PasteBox label={labels.yourData} value={ui.pasted} onChange={onPaste} onSubmit={onCreate} />
      {notice ? <output className="demo-hint">{notice}</output> : null}
    </>
  );
}

function colorSummary(highlighted: readonly string[]): string {
  if (highlighted.length === 1) return `${highlighted[0]} highlighted`;
  if (highlighted.length > 1) return `${highlighted.length} highlighted`;
  return 'Series, theme palette';
}

function ColorsSection({
  open,
  colors,
  onToggle,
  onHighlight,
}: {
  open: boolean;
  colors: FirstChartPanelProps['colors'];
  onToggle: () => void;
  onHighlight: (values: string[]) => void;
}) {
  const { series, highlighted } = colors;
  const tick = (name: string, checked: boolean) =>
    onHighlight(series.filter((entry) => (entry === name ? checked : highlighted.includes(entry))));
  return (
    <div className="demo-field">
      <button type="button" className="walkthrough-section" aria-expanded={open} onClick={onToggle}>
        Colors <span className="demo-hint">{colorSummary(highlighted)}</span>
      </button>
      {open ? (
        <>
          <RadioRow
            legend={labels.colorMode}
            options={[
              { value: 'normal', label: labels.series },
              { value: 'highlight', label: labels.highlight },
            ]}
            value={highlighted.length ? 'highlight' : 'normal'}
            onChange={(mode) => onHighlight(mode === 'highlight' ? series.slice(0, 1) : [])}
          />
          {highlighted.length
            ? series.map((name) => (
                <CheckRow
                  key={name}
                  series={name}
                  checked={highlighted.includes(name)}
                  onChange={(checked) => tick(name, checked)}
                />
              ))
            : null}
        </>
      ) : null}
    </div>
  );
}

function VisualizeStep(props: FirstChartPanelProps) {
  const { ui, title, onTab } = props;
  const ids = useTabIds<TabId>();
  return (
    <>
      <Tabs
        tabs={VISUALIZE_TABS}
        selected={ui.tab}
        onSelect={onTab}
        label="Visualize"
        ids={ids}
        className="demo-tabs"
        tabClassName="demo-tab"
      />
      <div role="tabpanel" id={ids.panel(ui.tab)} aria-labelledby={ids.tab(ui.tab)}>
        {ui.tab === 'annotate' ? (
          <>
            {/* The Title field sits in Annotate's Text section (apps/web/src/steps/visualize/annotate/TextSection.tsx:77). */}
            <h3 className="demo-label">Text</h3>
            <DraftField
              field="title"
              label={labels.title}
              value={title.value}
              draft={title.draft}
              disabled={false}
              onDraft={title.onDraft}
              onCommit={title.onCommit}
            />
          </>
        ) : ui.tab === 'refine' ? (
          <ColorsSection
            open={ui.colorsOpen}
            colors={props.colors}
            onToggle={props.onToggleColors}
            onHighlight={props.onHighlight}
          />
        ) : (
          <p className="demo-hint">{TRY_IN_EDITOR}</p>
        )}
      </div>
    </>
  );
}

function EditorScreen(props: FirstChartPanelProps) {
  const { ui, onScreen, undo, redo } = props;
  return (
    <>
      <BrandLink onScreen={onScreen} />
      <nav aria-label="Steps" className="demo-tabs">
        {EDITOR_STEPS.map(({ id, name }) => (
          <ScreenLink key={id} screen={id} current={ui.screen === id} onScreen={onScreen}>
            {name}
          </ScreenLink>
        ))}
      </nav>
      {/* The canvas and Data toolbars hold Undo then Redo (apps/web/src/editor/CanvasToolbar.tsx, DataToolbar.tsx). */}
      <div className="walkthrough-toolbar">
        <HistoryButton name="Undo" {...undo} />
        <HistoryButton name="Redo" {...redo} />
      </div>
      {ui.screen === 'data' ? (
        <p className="demo-hint">Columns: {columnTypesSentence(sampleColumns())}.</p>
      ) : ui.screen === 'visualize' ? (
        <VisualizeStep {...props} />
      ) : (
        <>
          {/* Export image sits in Publish's Image section (apps/web/src/steps/publish/ImageSection.tsx:67). */}
          <h3 className="demo-label">Image</h3>
          {/* A demo never downloads, whoever presses: the editor saves the PNG. */}
          <button
            type="button"
            className="btn btn-sm self-start"
            title={TRY_IN_EDITOR}
            onClick={(event) => event.preventDefault()}
          >
            {labels.exportImage}
          </button>
        </>
      )}
    </>
  );
}

/** The panel for the current screen; the editor's steps carry Undo and Redo in their toolbar. */
export function FirstChartPanel(props: FirstChartPanelProps) {
  const { ui } = props;
  return (
    <InspectorPanel title="Editor">
      {ui.screen === 'charts' ? (
        <ChartsScreen onScreen={props.onScreen} />
      ) : ui.screen === 'new' ? (
        <NewChartScreen {...props} />
      ) : inEditor(ui.screen) ? (
        <EditorScreen {...props} />
      ) : null}
    </InspectorPanel>
  );
}
