import { type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  chartHeightStyle,
  type DemoCheckpoint,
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
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { suggestionCall } from '../../../lib/studio-chart-gallery';
import { demoContext, type OperationCall, specFor, staticSvg } from '../../../lib/studio-demo';
import { CHOOSE_TYPE_ID, CHOOSE_TYPE_SCRIPT, END_CALLS, END_UI } from './choose-a-chart-type';
import { ChooseTypePanel } from './choose-a-chart-type-panels';
import { start, stillAlt } from './choose-a-chart-type-project';
import { type ChooseTypeUi, START_UI, uiFromCheckpoint } from './choose-a-chart-type-ui';

export type ChooseTypeOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext(CHOOSE_TYPE_ID, () => 1000);
const end = () => playCalls(start(), END_CALLS, context());
const END: DemoCheckpoint = { calls: END_CALLS, ui: END_UI };
const SIZES = { phone: 320, host: { narrow: 320, wide: 400 }, drawn: { narrow: 320, wide: 400 } };
export function useChooseChartType({
  label = CHOOSE_TYPE_ID,
  autoplay = false,
  timing,
  script = CHOOSE_TYPE_SCRIPT,
}: ChooseTypeOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stillId = useId().replace(/[^\w-]/g, '');
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [panelKey, setPanelKey] = useState(0);
  const [ui, setUi] = useState<ChooseTypeUi>(() => uiFromCheckpoint(END_UI));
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
  const live = useLiveChart(host, motion ? spec : null, {
    label: 'choose a chart type',
    waitForEntrance: false,
  });
  const show = (next: ChooseTypeUi) => {
    setUi(next);
  };
  const showEnd = () => {
    project.showEnd();
    setPanelKey((key) => key + 1);
    show(uiFromCheckpoint(END_UI));
  };
  const restore = async (checkpoint: DemoCheckpoint) => {
    await project.applyCheckpoint(checkpoint);
    setPanelKey((key) => key + 1);
    flushSync(() => show(uiFromCheckpoint(checkpoint.ui)));
  };
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        setPanelKey((key) => key + 1);
        show(START_UI);
      },
      showEnd,
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: CHOOSE_TYPE_ID, label, autoplay, timing },
  );
  const panel = (
    <ChooseTypePanel
      key={panelKey}
      ui={ui}
      project={project.project}
      undoLabel={project.undoLabel}
      refusal={project.refusal}
      onUi={(next) => show(next)}
      onUndo={project.undo}
      onChoose={(type, suggested) => {
        const call: OperationCall | null = suggested
          ? suggestionCall(project.project, type)
          : { name: 'chartType.choose', input: { type } };
        if (call) project.apply(call);
      }}
      onValues={(role, column) =>
        project.apply({ name: 'columns.set', input: { role, columns: column ? [column] : [] } })
      }
    />
  );
  const drawn = hydrated && motion && live.state === 'drawn';
  const still = useMemo<ReactNode>(
    () => (
      <div role="img" aria-label={stillAlt(project.project)}>
        {(['narrow', 'wide'] as const).map((width) => (
          <div
            key={width}
            data-still={width}
            dangerouslySetInnerHTML={{
              __html: staticSvg(project.project, {
                width: STILL_WIDTHS[width],
                height: SIZES.drawn[width],
                chromeLayout: 'subtract',
                idPrefix: `shape-${stillId}-${width}`,
              }),
            }}
          />
        ))}
      </div>
    ),
    [project.project, stillId],
  );
  const chart = (
    <div
      className="demo-stage"
      role="img"
      aria-label={stillAlt(project.project)}
      style={{
        ...chartHeightStyle(SIZES),
        ['--demo-still-wide-width' as string]: `${STILL_WIDTHS.wide}px`,
        ['--demo-still-narrow-width' as string]: `${STILL_WIDTHS.narrow}px`,
        ['--demo-stacked-overflow' as string]: '0px',
      }}
    >
      {drawn ? null : <DemoStill>{still}</DemoStill>}
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
      <StillNote failed={live.state === 'failed'} />
    </div>
  );
  return {
    rootRef,
    player,
    panel,
    chart,
    chartFailed: live.state === 'failed',
    showResult: (index: number) => restore(chapterResult(CHOOSE_TYPE_SCRIPT, END, index)),
    showStart: (index: number) => restore(CHOOSE_TYPE_SCRIPT[index].checkpoint),
    showEnd,
  };
}
