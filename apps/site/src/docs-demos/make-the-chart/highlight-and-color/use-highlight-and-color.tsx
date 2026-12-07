/** W8's project history, chapter restoration and real chart selection. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { elementFor, partFrom, partKey } from '../../../components/landing/refine/refine-states';
import { measureParts } from '../../../components/landing/refine/refine-targets';
import {
  chartHeightStyle,
  type DemoCheckpoint,
  type DemoScript,
  type DemoTiming,
  PartTargets,
  playCalls,
  useDemo,
  useDemoProject,
  useLiveChart,
  useMeasuredStage,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor } from '../../../lib/studio-demo';
import {
  HIGHLIGHT_END_CALLS,
  HIGHLIGHT_END_UI,
  HIGHLIGHT_ID,
  HIGHLIGHT_SCRIPT,
  STORY_SERIES,
} from './highlight-and-color';
import { HighlightPanel } from './highlight-and-color-panels';
import { chartDescription, colorsOf, start } from './highlight-and-color-project';
import { type HighlightUi, START_UI, uiFromCheckpoint } from './highlight-and-color-ui';

export type HighlightOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const SIZES = { phone: 320, host: { narrow: 320, wide: 400 }, drawn: { narrow: 320, wide: 400 } };
const END = { calls: HIGHLIGHT_END_CALLS, ui: HIGHLIGHT_END_UI };
const END_UI = uiFromCheckpoint(HIGHLIGHT_END_UI);
const context = () => demoContext('highlight', () => 1000);
const end = () => playCalls(start(), HIGHLIGHT_END_CALLS, context());
const PART = { kind: 'series', name: STORY_SERIES } as const;
const readParts = (stage: HTMLElement, svg: SVGSVGElement | null) =>
  measureParts(stage, svg, [PART]);

export function useHighlightAndColor({
  label = HIGHLIGHT_ID,
  autoplay = false,
  timing,
  script = HIGHLIGHT_SCRIPT,
}: HighlightOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState<HighlightUi>(END_UI);
  const project = useDemoProject({
    start,
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const select = (name: string | null) =>
    setUi((current) => ({ ...current, tab: 'refine', colorsOpen: true, selected: name }));
  const live = useLiveChart(host, spec, {
    label: 'highlight and color',
    waitForEntrance: false,
    interaction: 'select',
    selectedElement: ui.selected ? elementFor({ kind: 'series', name: ui.selected }) : null,
    onSelect: (element) => {
      const part = partFrom(element);
      if (part?.kind === 'series') select(part.name);
    },
    onDeselect: () => select(null),
  });
  const { stageRef, boxes, measure } = useMeasuredStage(host, live.draws, readParts, {});
  // A proxy click or checkpoint changes the inspector selection without a chart gesture.
  useLayoutEffect(() => {
    if (live.state === 'drawn')
      live.chart.current?.select(
        ui.selected ? elementFor({ kind: 'series', name: ui.selected }) : null,
        { focus: false },
      );
  }, [live.chart, live.state, ui.selected]);
  const showEnd = () => {
    project.showEnd();
    setUi(END_UI);
  };
  const restore = async (checkpoint: DemoCheckpoint) => {
    const next = uiFromCheckpoint(checkpoint.ui);
    await project.applyCheckpoint(checkpoint);
    flushSync(() => setUi(next));
  };
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        setUi(START_UI);
      },
      showEnd,
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
        flushSync(measure);
      },
      settle: async () => {
        await live.settle();
        flushSync(measure);
      },
    },
    { id: HIGHLIGHT_ID, label, autoplay, timing },
  );
  const colors = useMemo(() => colorsOf(project.project), [project.project]);
  const panel = (
    <div>
      <HighlightPanel
        ui={ui}
        colors={colors}
        undo={project.undoLabel}
        onUndo={project.undo}
        onClear={() => select(null)}
        onTab={(tab) => setUi((current) => ({ ...current, tab }))}
        onToggle={() => setUi((current) => ({ ...current, colorsOpen: !current.colorsOpen }))}
        onHighlight={(values) => project.apply({ name: 'colors.setHighlight', input: { values } })}
        onPalette={(scheme) =>
          project.apply({
            name: 'colors.setPalette',
            input: { scheme: scheme === 'theme' ? null : scheme },
          })
        }
      />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </div>
  );
  const drawn = live.state === 'drawn';
  const box = boxes[partKey(PART)];
  const chart = (
    <section
      aria-label={chartDescription(project.project)}
      ref={stageRef}
      className="demo-stage"
      style={{
        ...chartHeightStyle(SIZES),
        ['--demo-stacked-overflow' as string]: '0px',
      }}
    >
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
      <PartTargets
        label="Chart parts"
        targets={[
          {
            id: 'renewables',
            name: 'Select the Renewables line',
            box: box ?? { left: 0, top: 0, width: 1, height: 1 },
            onPress: () => select(STORY_SERIES),
          },
        ]}
      />
    </section>
  );
  return {
    sizes: SIZES,
    rootRef,
    player,
    panel,
    chart,
    chartFailed: live.state === 'failed',
    showEnd,
    showResult: (index: number) => restore(chapterResult(HIGHLIGHT_SCRIPT, END, index)),
    showStart: (index: number) => restore(HIGHLIGHT_SCRIPT[index].checkpoint),
  };
}
