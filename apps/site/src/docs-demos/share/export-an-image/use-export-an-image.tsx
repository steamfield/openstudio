import { useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { fitZoom, useStageWidth } from '../../../components/landing/publish/stage-width';
import {
  chartHeightStyle,
  type DemoCheckpoint,
  type DemoScript,
  DemoStill,
  type DemoTiming,
  playCalls,
  StillNote,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor, staticSvg } from '../../../lib/studio-demo';
import { END_CALLS, END_UI, ID, SCRIPT, START_UI } from './export-an-image';
import { Panel } from './export-an-image-panels';
import { start, stillAlt } from './export-an-image-project';
import { uiFromCheckpoint } from './export-an-image-ui';
export type Options = {
  autoplay?: boolean;
  label?: string;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext(ID, () => 1000);
const end = () => playCalls(start(), END_CALLS, context());
const END = { calls: END_CALLS, ui: END_UI };
export function useShare({ autoplay = false, label = ID, timing, script = SCRIPT }: Options = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState(() => uiFromCheckpoint(END_UI));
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
  const live = useLiveChart(host, motion ? spec : null, { label: ID, waitForEntrance: false });
  const restore = async (checkpoint: DemoCheckpoint) => {
    await project.applyCheckpoint(checkpoint);
    flushSync(() => setUi(uiFromCheckpoint(checkpoint.ui)));
  };
  const showEnd = () => {
    project.showEnd();
    setUi(uiFromCheckpoint(END_UI));
  };
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        setUi(uiFromCheckpoint(START_UI));
      },
      showEnd,

      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: ID, label, autoplay, timing },
  );
  const id = useId().replace(/[^\w-]/g, '');
  const still = useMemo(
    () => (
      <div
        role="img"
        aria-label={stillAlt()}
        dangerouslySetInnerHTML={{
          __html: staticSvg(project.project, {
            width: 560,
            height: 320,
            chromeLayout: 'subtract',
            idPrefix: `${id}-share`,
          }),
        }}
      />
    ),
    [project.project, id],
  );
  const drawn = hydrated && motion && live.state === 'drawn';
  const available = useStageWidth(stage);
  const width =
    (
      { phone: 320, tablet: 768, desktop: 1280, social: 1200, square: 1080 } as Record<
        string,
        number
      >
    )[ui.size] ?? 560;
  const chart = (
    <div
      ref={stage}
      className="demo-stage"
      style={chartHeightStyle({
        phone: 320,
        host: { narrow: 320, wide: 320 },
        drawn: { narrow: 320, wide: 320 },
      })}
    >
      <div className="relative" style={{ width, zoom: fitZoom(width, available) }}>
        {drawn ? null : <DemoStill>{still}</DemoStill>}
        <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
          <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
        </div>
      </div>
      <StillNote failed={live.state === 'failed'} />
    </div>
  );
  const panel = (
    <>
      <Panel ui={ui} onUi={setUi} />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </>
  );
  return {
    rootRef,
    player,
    panel,
    chart,
    chartFailed: live.state === 'failed',
    showEnd,
    showStart: (index: number) => restore(SCRIPT[index].checkpoint),
    showResult: (index: number) => restore(chapterResult(SCRIPT, END, index)),
  };
}
