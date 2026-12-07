/**
 * W1's island state as one hook, in the shape `WalkthroughIsland` takes
 * (README "Contracts and layout"): the player, the panel, the chart stage and
 * whether the chart failed. The player's root is the panel, where every W1
 * target lives, so the hook needs nothing from the frame around it.
 */
import { type ReactNode, useMemo, useRef, useState } from 'react';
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
import { demoContext, specFor, staticSvg } from '../../lib/studio-demo';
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
};

const SIZES = {
  phone: 320,
  host: { narrow: 320, wide: 400 },
  drawn: { narrow: 320, wide: 400 },
};
const END_UI = uiFromCheckpoint(FIRST_CHART_END_UI);
/** Chapter 1's still: no chart yet. */
const NO_CHART_STILL = 0;

/** Shown when a reader presses Create chart on text other than the sample. */
export const OWN_DATA_NOTICE =
  'This demo charts its sample table. Try your own data in the editor.';

const context = () => demoContext('first-chart', () => 1000);
const end = () => playCalls(start(), FIRST_CHART_END_CALLS, context());

/** The still for each chapter's start, and the end's after the last chapter; drawn once, on demand. */
const stills = new Map<number, ReactNode>();
function stillFor(index: number): ReactNode {
  const cached = stills.get(index);
  if (cached) return cached;
  const chapter = FIRST_CHART_SCRIPT[index];
  const ui = chapter ? uiFromCheckpoint(chapter.checkpoint.ui) : END_UI;
  const project = inEditor(ui.screen)
    ? playCalls(start(), chapter ? chapter.checkpoint.calls : FIRST_CHART_END_CALLS, context())
        .project
    : null;
  // One still per width, as demo-still.css shows the one that fits the viewport.
  const still = (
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
                  idPrefix: `first-chart-${index}-${id}`,
                }),
              }}
            />
          ))
        : null}
    </div>
  );
  stills.set(index, still);
  return still;
}

/** W1's player, panel and chart. Options are for tests and phase 1's frame; the defaults are the docs page's. */
export function useFirstChart({
  label = FIRST_CHART_ID,
  autoplay = false,
  timing,
  script = FIRST_CHART_SCRIPT,
}: FirstChartOptions = {}): FirstChartParts {
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState<FirstChartUi>(END_UI);
  const [notice, setNotice] = useState<string | null>(null);
  // False while the end state shows, so the end's still stands in for the chart.
  const [positioned, setPositioned] = useState(false);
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
  const show = (next: FirstChartUi, isPositioned: boolean) => {
    setUi(next);
    setNotice(null);
    setPositioned(isPositioned);
  };
  const restore = async (checkpoint: DemoCheckpoint) => {
    const next = uiFromCheckpoint(checkpoint.ui);
    await project.applyCheckpoint(checkpoint);
    flushSync(() => show(next, true));
  };
  const typing = bindField(project, (element) => element.dataset.field ?? null);
  const player = useDemo(
    root,
    script,
    {
      reset: () => {
        project.reset();
        show(START_UI, true);
      },
      showEnd: () => {
        project.showEnd();
        show(END_UI, false);
      },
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
  // Without a running player, a seek restores the chapter here so the panel matches its still.
  const seek = async (index: number) => {
    const chapter = FIRST_CHART_SCRIPT[index];
    if (player.status === 'still' && chapter) await restore(chapter.checkpoint);
    await player.seek(index);
  };
  const colors = colorsOf(project.project);
  const panel = (
    <div ref={root}>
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
          onUndo: project.undo,
        }}
        onScreen={(screen) => setUi((current) => ({ ...current, screen }))}
        onPaste={(text) => setUi((current) => ({ ...current, pasted: text }))}
        onCreate={() => {
          if (!ui.pasted.trim()) return;
          if (!isSample(ui.pasted)) {
            setNotice(OWN_DATA_NOTICE);
            return;
          }
          const created = project.apply({ name: 'chartType.applyFirstSuggestion', input: {} });
          if (created.ok) setUi((current) => ({ ...current, screen: 'data' }));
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
      {drawn ? null : (
        <DemoStill>
          {stillFor(
            isTable ? NO_CHART_STILL : positioned ? player.chapterIndex : FIRST_CHART_SCRIPT.length,
          )}
        </DemoStill>
      )}
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
      <StillNote failed={chartState === 'failed'} />
    </div>
  );
  return { player: { ...player, seek }, panel, chart, chartFailed: chartState === 'failed' };
}
