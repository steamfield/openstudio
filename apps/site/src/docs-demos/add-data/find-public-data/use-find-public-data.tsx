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
import { demoContext, type StudioProject, specFor, staticSvg } from '../../../lib/studio-demo';
import {
  FIND_PUBLIC_DATA_END_CALLS,
  FIND_PUBLIC_DATA_END_UI,
  FIND_PUBLIC_DATA_ID,
  FIND_PUBLIC_DATA_SCRIPT,
  IMPORT,
} from './find-public-data';
import {
  FindPublicDataPanel,
  isSampleQuery,
  isSampleRequest,
  SAMPLE_NOTICE,
} from './find-public-data-panels';
import { start, stillAlt } from './find-public-data-project';
import { type FindPublicDataUi, START_UI, uiFromCheckpoint } from './find-public-data-ui';
import { QUERY } from './fixture';

export type FindPublicDataOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const SIZES = {
  phone: 700,
  host: { narrow: 700, wide: 700 },
  drawn: { narrow: 700, wide: 700 },
};
const END: DemoCheckpoint = { calls: FIND_PUBLIC_DATA_END_CALLS, ui: FIND_PUBLIC_DATA_END_UI };
const END_UI = uiFromCheckpoint(FIND_PUBLIC_DATA_END_UI);

const context = () => demoContext('find-public-data', () => 1000);
const end = () => playCalls(start(), FIND_PUBLIC_DATA_END_CALLS, context());

/** A still of `project` as the chart shows it, or "No chart yet" before accepting the data plan. */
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
                  idPrefix: `find-public-data-${key}-${id}`,
                }),
              }}
            />
          ))
        : null}
    </div>
  );
}

/** One real project history, with the search and transcript kept as UI state. */
export function useFindPublicData({
  label = FIND_PUBLIC_DATA_ID,
  autoplay = false,
  timing,
  script = FIND_PUBLIC_DATA_SCRIPT,
}: FindPublicDataOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stillId = useId().replace(/[^\w-]/g, '');
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState<FindPublicDataUi>(END_UI);
  const [notice, setNotice] = useState<string | null>(null);
  const project = useDemoProject({
    start,
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const imported = (project.project.sourceColumns?.length ?? 0) > 0;
  const showChart = ui.screen === 'assistant' && imported;
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, motion && showChart ? spec : null, {
    label: 'find public data',
    waitForEntrance: false,
  });
  const show = (next: FindPublicDataUi) => {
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
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        show(START_UI);
      },
      showEnd,
      type: ({ element, text }) =>
        setUi((current) => ({
          ...current,
          [element.dataset.field === 'request' ? 'request' : 'query']: text,
        })),
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: FIND_PUBLIC_DATA_ID, label, autoplay, timing },
  );
  const panel = (
    <FindPublicDataPanel
      ui={ui}
      onReset={() => {
        project.reset();
        show(START_UI);
      }}
      imported={imported}
      undo={project.undoLabel}
      notice={notice}
      onQuery={(query) => setUi((current) => ({ ...current, query }))}
      onSearch={() => {
        if (!isSampleQuery(ui.query)) {
          setNotice(SAMPLE_NOTICE);
          return;
        }
        show({ ...START_UI, screen: 'results', query: QUERY });
      }}
      onSelect={() => setUi((current) => ({ ...current, screen: 'detail' }))}
      onDataset={() => {
        project.reset();
        show({ ...START_UI, screen: 'assistant', query: QUERY, request: QUERY });
      }}
      onRequest={(request) => setUi((current) => ({ ...current, request }))}
      onSend={() => {
        if (!isSampleRequest(ui.request)) {
          setNotice(SAMPLE_NOTICE);
          return;
        }
        show({ ...ui, request: '', transcript: true });
      }}
      onUse={() => project.apply(IMPORT)}
      onUndo={project.undo}
    />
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
    showResult: (index: number) => restore(chapterResult(FIND_PUBLIC_DATA_SCRIPT, END, index)),
    showStart: (index: number) => restore(FIND_PUBLIC_DATA_SCRIPT[index].checkpoint),
    showEnd,
  };
}
