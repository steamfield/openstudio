/**
 * W1's island state as one hook, in the shape `WalkthroughIsland` takes
 * (README "Contracts and layout"): the player, the panel, the chart stage and
 * whether the chart failed, plus `rootRef`, which the walkthrough attaches to
 * its frame, and `showResult` for a seek nothing will play.
 *
 * The chart is always drawn from the panel's project: the live chart when
 * motion is allowed, else a still of the same project, so a reader's Create
 * chart, Undo, Redo or Highlight shows on it either way.
 */
import { type ReactNode, type RefObject, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  bindField,
  chartHeightStyle,
  type DemoCheckpoint,
  type DemoPlayer,
  type DemoScript,
  DemoStill,
  type DemoTiming,
  playCalls,
  STILL_WIDTHS,
  StillNote,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
} from '../../demo';
import { chapterResult } from '../../demo/react/WalkthroughIsland';
import { demoContext, type StudioProject, specFor, staticSvg } from '../../lib/studio-demo';
import {
  FIRST_CHART_END_CALLS,
  FIRST_CHART_END_UI,
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
} from './first-chart';
import { FirstChartPanel } from './first-chart-panels';
import { colorsOf, fieldCall, fieldValue, isSample, start, stillAlt } from './first-chart-project';
import { type FirstChartUi, inEditor, START_UI, uiFromCheckpoint } from './first-chart-ui';

export type FirstChartOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};

/** `WalkthroughIslandProps` without `demoId` and `title`. */
export type FirstChartParts = {
  player: DemoPlayer;
  panel: ReactNode;
  chart: ReactNode;
  chartFailed: boolean;
  showResult: (index: number) => Promise<void>;
  showStart: (index: number) => Promise<void>;
  showEnd: () => void;
  rootRef: RefObject<HTMLElement | null>;
};

const SIZES = {
  phone: 320,
  host: { narrow: 320, wide: 400 },
  drawn: { narrow: 320, wide: 400 },
};
const END: DemoCheckpoint = { calls: FIRST_CHART_END_CALLS, ui: FIRST_CHART_END_UI };
const END_UI = uiFromCheckpoint(FIRST_CHART_END_UI);

/** Shown when a reader presses Create chart on text other than the sample. */
export const OWN_DATA_NOTICE =
  'This demo charts its sample table. Try your own data in the editor.';

const context = () => demoContext('first-chart', () => 1000);
const end = () => playCalls(start(), FIRST_CHART_END_CALLS, context());

/** A still of `project` as the chart shows it, or "No chart yet" before Create chart. */
function stillOf(project: StudioProject | null, key: string): ReactNode {
  // One still per width, as demo-still.css shows the one that fits the viewport.
  return (
    <div role="img" aria-label={stillAlt(project)}>
      {project
        ? (['narrow', 'wide'] as const).map((id) => (
            <div
              key={id}
              data-still={id}
              dangerouslySetInnerHTML={{
                __html: staticSvg(project, {
                  width: STILL_WIDTHS[id],
                  height: SIZES.drawn[id],
                  chromeLayout: 'subtract',
                  idPrefix: `first-chart-${key}-${id}`,
                }),
              }}
            />
          ))
        : null}
    </div>
  );
}

/** W1's player, panel and chart. Options are for tests; the defaults are the docs page's. */
export function useFirstChart({
  label = FIRST_CHART_ID,
  autoplay = false,
  timing,
  script = FIRST_CHART_SCRIPT,
}: FirstChartOptions = {}): FirstChartParts {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  // SVG ids reach url(#...) references, so keep to plain characters.
  const stillId = useId().replace(/[^\w-]/g, '');
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState<FirstChartUi>(END_UI);
  const [notice, setNotice] = useState<string | null>(null);
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  // Undoing Create chart's pick leaves the pasted table, which outgrows the chart's fixed stage.
  const isTable = project.project.chartType === 'table';
  const showChart = inEditor(ui.screen) && !isTable;
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, motion && showChart ? spec : null, {
    label: 'first chart',
    waitForEntrance: false,
  });
  const show = (next: FirstChartUi) => {
    setUi(next);
    setNotice(null);
  };
  const showEnd = () => {
    project.showEnd();
    show(END_UI);
  };
  const restore = async (checkpoint: DemoCheckpoint) => {
    const next = uiFromCheckpoint(checkpoint.ui);
    await project.applyCheckpoint(checkpoint);
    flushSync(() => show(next));
  };
  const typing = bindField(project, (element) => element.dataset.field ?? null);
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        show(START_UI);
      },
      showEnd,
      paste: ({ text }) => setUi((current) => ({ ...current, pasted: text })),
      type: typing,
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: FIRST_CHART_ID, label, autoplay, timing },
  );
  const showResult = (index: number) => restore(chapterResult(FIRST_CHART_SCRIPT, END, index));
  const showStart = (index: number) => restore(FIRST_CHART_SCRIPT[index].checkpoint);
  const colors = colorsOf(project.project);
  const panel = (
    <div>
      <FirstChartPanel
        ui={ui}
        notice={notice}
        title={{
          value: fieldValue(project.project, 'title') ?? '',
          draft: project.draftValue?.key === 'title' ? project.draftValue.text : null,
          onDraft: (text) => project.draft('title', text),
          onCommit: () => project.commit('title'),
        }}
        colors={colors}
        undo={{
          label: project.undoLabel,
          disabled: !hydrated || project.undoLabel === null,
          onPress: project.undo,
        }}
        redo={{
          label: project.redoLabel,
          disabled: !hydrated || project.redoLabel === null,
          onPress: project.redo,
        }}
        onScreen={(screen) => setUi((current) => ({ ...current, screen }))}
        onPaste={(text) => setUi((current) => ({ ...current, pasted: text }))}
        onCreate={() => {
          if (!ui.pasted.trim()) return;
          if (!isSample(ui.pasted)) {
            setNotice(OWN_DATA_NOTICE);
            return;
          }
          // The editor makes a new chart with its own history (apps/web/src/library/use-start-chart.ts).
          project.reset();
          const created = project.apply({ name: 'chartType.applyFirstSuggestion', input: {} });
          if (created.ok)
            setUi((current) => ({
              ...current,
              screen: 'data',
              tab: START_UI.tab,
              colorsOpen: START_UI.colorsOpen,
            }));
        }}
        onTab={(tab) => setUi((current) => ({ ...current, tab }))}
        onToggleColors={() => setUi((current) => ({ ...current, colorsOpen: !current.colorsOpen }))}
        onHighlight={(values) => project.apply({ name: 'colors.setHighlight', input: { values } })}
      />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </div>
  );
  const chartState = motion && showChart ? live.state : 'waiting';
  const drawn = hydrated && chartState === 'drawn';
  const still = useMemo(
    () => stillOf(showChart ? project.project : null, stillId),
    [showChart, project.project, stillId],
  );
  const chart = (
    <div
      className="demo-stage"
      style={{
        ...chartHeightStyle(SIZES),
        ['--demo-still-wide-width' as string]: `${STILL_WIDTHS.wide}px`,
        ['--demo-still-narrow-width' as string]: `${STILL_WIDTHS.narrow}px`,
        // Host and drawn heights match, so the stacked chart has no overflow to make room for.
        ['--demo-stacked-overflow' as string]: '0px',
      }}
    >
      {drawn ? null : <DemoStill>{still}</DemoStill>}
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
      <StillNote failed={chartState === 'failed'} />
    </div>
  );
  return {
    rootRef,
    player,
    panel,
    chart,
    chartFailed: chartState === 'failed',
    showResult,
    showStart,
    showEnd,
  };
}
