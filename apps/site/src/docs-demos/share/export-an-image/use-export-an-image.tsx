import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { fitZoom, useStageWidth } from '../../../components/landing/publish/stage-width';
import {
  chartHeightStyle,
  type DemoCheckpoint,
  type DemoScript,
  type DemoTiming,
  playCalls,
  useDemo,
  useDemoProject,
  useLiveChart,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext } from '../../../lib/studio-demo';
import {
  DEFAULT_IMAGE_OPTIONS,
  type ImageOptions,
  imageSize,
  imageSpec,
} from '../../../lib/studio-image';
import { END_CALLS, END_UI, ID, SCRIPT, START_UI } from './export-an-image';
import { Panel } from './export-an-image-panels';
import { start } from './export-an-image-project';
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
const SIZES = { phone: 320, host: { narrow: 320, wide: 320 }, drawn: { narrow: 320, wide: 320 } };
export function useShare({ autoplay = false, label = ID, timing, script = SCRIPT }: Options = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState(() => uiFromCheckpoint(END_UI));
  const project = useDemoProject({
    start,
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const available = useStageWidth(stage);
  const options: ImageOptions = {
    ...DEFAULT_IMAGE_OPTIONS,
    format: ui.format,
    size: { preset: ui.size },
    chartOnly: ui.chartOnly,
  };
  const size = imageSize(options);
  const width = size.width ?? 560;
  // Width-only presets use the preview host's height, as the editor's export does.
  const height = size.height ?? SIZES.host.wide;
  const spec = useMemo(
    () =>
      available === null
        ? null
        : {
            ...imageSpec(project.project.spec, {
              ...DEFAULT_IMAGE_OPTIONS,
              format: ui.format,
              size: { preset: ui.size },
              chartOnly: ui.chartOnly,
            }),
            width,
            height,
            chromeLayout: 'subtract' as const,
            animation: false,
          },
    [project.project, width, height, available, ui.format, ui.size, ui.chartOnly],
  );
  const live = useLiveChart(host, spec, { label: ID, waitForEntrance: false });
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
  const drawn = live.state === 'drawn';
  const chart = (
    <div
      ref={stage}
      className="demo-stage"
      style={{ ...chartHeightStyle(SIZES), minHeight: SIZES.host.wide }}
    >
      <div
        className="relative"
        style={{ width, zoom: Math.min(fitZoom(width, available), SIZES.host.wide / height) }}
      >
        <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
          <div
            ref={host}
            className="demo-chart demo-live"
            style={{ height }}
            data-drawn={drawn ? '' : undefined}
          />
        </div>
      </div>
    </div>
  );
  const panel = (
    <>
      <Panel ui={ui} onUi={setUi} />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </>
  );
  return {
    sizes: SIZES,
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
