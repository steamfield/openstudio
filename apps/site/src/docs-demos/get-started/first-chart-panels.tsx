/**
 * W1's editor lookalike: the chart list, New chart's paste box, and the
 * editor's Data, Visualize and Publish steps with the Undo button. Built from
 * `src/demo/editor-look/`; the labels are the editor's (sources listed in
 * `first-chart.ts`). The island owns every state; these only render it.
 */
import type { MouseEvent, ReactNode } from 'react';
import {
  CheckRow,
  DraftField,
  InspectorPanel,
  PasteBox,
  RadioRow,
  Tabs,
  UndoButton,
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

/** The top bar's brand link back to the chart list (apps/web/src/shared/Brand.tsx). */
function BrandLink({ onScreen }: Pick<FirstChartPanelProps, 'onScreen'>) {
  return (
    <ScreenLink screen="charts" onScreen={onScreen}>
      OpenStudio
    </ScreenLink>
  );
}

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
  undo: { label: string | null; disabled: boolean; onUndo: () => void };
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
      aria-current={current ? 'page' : undefined}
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
      <button type="button" aria-expanded={open} onClick={onToggle}>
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
  const { ui, onScreen } = props;
  return (
    <>
      <BrandLink onScreen={onScreen} />
      <nav aria-label="Steps">
        {EDITOR_STEPS.map(({ id, name }) => (
          <ScreenLink key={id} screen={id} current={ui.screen === id} onScreen={onScreen}>
            {name}
          </ScreenLink>
        ))}
      </nav>
      {ui.screen === 'data' ? (
        <p className="demo-hint">Columns: {columnTypesSentence(sampleColumns())}.</p>
      ) : ui.screen === 'visualize' ? (
        <VisualizeStep {...props} />
      ) : (
        <>
          {/* Export image sits in Publish's Image section (apps/web/src/steps/publish/ImageSection.tsx:67). */}
          <h3 className="demo-label">Image</h3>
          {/* A demo never downloads, whoever presses: the editor saves the PNG. */}
          <button type="button" title={TRY_IN_EDITOR} onClick={(event) => event.preventDefault()}>
            {labels.exportImage}
          </button>
        </>
      )}
    </>
  );
}

/** The panel for the current screen, with Undo below it. */
export function FirstChartPanel(props: FirstChartPanelProps) {
  const { ui, undo } = props;
  return (
    <InspectorPanel title="Editor">
      {ui.screen === 'charts' ? (
        <ChartsScreen onScreen={props.onScreen} />
      ) : ui.screen === 'new' ? (
        <NewChartScreen {...props} />
      ) : inEditor(ui.screen) ? (
        <EditorScreen {...props} />
      ) : null}
      <div className="demo-actions">
        <UndoButton label={undo.label} disabled={undo.disabled} onUndo={undo.onUndo} />
      </div>
    </InspectorPanel>
  );
}
