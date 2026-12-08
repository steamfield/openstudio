/**
 * W1's island state as one hook, in the shape `WalkthroughIsland` takes
 * (README "Contracts and layout"): the player, the panel, the chart stage and
 * whether the chart failed, plus `rootRef`, which the walkthrough attaches to
 * its frame, and `showResult` for a seek nothing will play.
 *
 * The live chart always draws the panel's project, including under reduced motion.
 */
import { type ReactNode, type RefObject, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  bindField,
  chartHeightStyle,
  type DemoCheckpoint,
  type DemoPlayer,
  type DemoScript,
  type DemoTiming,
  playCalls,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
} from '../../demo';
import { chapterResult } from '../../demo/react/WalkthroughIsland';
import { demoContext, specFor } from '../../lib/studio-demo';
import {
  FIRST_CHART_END_CALLS,
  FIRST_CHART_END_UI,
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
} from './first-chart';
import { FirstChartPanel } from './first-chart-panels';
import {
  chartDescription,
  colorsOf,
  fieldCall,
  fieldValue,
  isSample,
  start,
} from './first-chart-project';
import { type FirstChartUi, inEditor, START_UI, uiFromCheckpoint } from './first-chart-ui';

export type FirstChartOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};

/** `WalkthroughIslandProps` without `demoId` and `title`. */
export type FirstChartParts = {
  sizes: typeof SIZES;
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
  // The desktop frame also reserves the tallest editor panel before hydration.
  host: { narrow: 320, wide: 416 },
  drawn: { narrow: 320, wide: 416 },
};
const END: DemoCheckpoint = { calls: FIRST_CHART_END_CALLS, ui: FIRST_CHART_END_UI };
const END_UI = uiFromCheckpoint(FIRST_CHART_END_UI);

/** Shown when a reader presses Create chart on text other than the sample. */
export const OWN_DATA_NOTICE =
  'This demo charts its sample table. Try your own data in the editor.';

const context = () => demoContext('first-chart', () => 1000);
const end = () => playCalls(start(), FIRST_CHART_END_CALLS, context());

/** W1's player, panel and chart. Options are for tests; the defaults are the docs page's. */
export function useFirstChart({
  label = FIRST_CHART_ID,
  autoplay = false,
  timing,
  script = FIRST_CHART_SCRIPT,
}: FirstChartOptions = {}): FirstChartParts {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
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
  const live = useLiveChart(host, showChart ? spec : null, {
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
  const chartState = showChart ? live.state : 'waiting';
  const drawn = hydrated && chartState === 'drawn';
  const chart = (
    <section
      aria-label={chartDescription(showChart ? project.project : null)}
      className="demo-stage"
      style={{
        ...chartHeightStyle(SIZES),
        // Host and drawn heights match, so the stacked chart has no overflow to make room for.
        ['--demo-stacked-overflow' as string]: '0px',
      }}
    >
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
    </section>
  );
  return {
    sizes: SIZES,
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
