import { useId, useMemo, useRef, useState } from 'react';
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
import { readPastedTable } from '../../../lib/studio-data';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import {
  PASTE_TABLE_END_CALLS,
  PASTE_TABLE_END_UI,
  PASTE_TABLE_ID,
  PASTE_TABLE_SCRIPT,
} from './paste-a-table';
import { PasteTablePanel } from './paste-a-table-panels';
import {
  context,
  fieldCall,
  fieldValue,
  replacementCall,
  start,
  stillAlt,
} from './paste-a-table-project';
import { type PasteTableUi, START_UI, uiFromCheckpoint } from './paste-a-table-ui';

export type PasteTableOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const END = { calls: PASTE_TABLE_END_CALLS, ui: PASTE_TABLE_END_UI };
const END_UI = uiFromCheckpoint(END.ui);
const end = () => playCalls(start(), PASTE_TABLE_END_CALLS, context());
const SIZES = { phone: 320, host: { narrow: 320, wide: 400 }, drawn: { narrow: 320, wide: 400 } };

export function usePasteTable({
  label = PASTE_TABLE_ID,
  autoplay = false,
  timing,
  script = PASTE_TABLE_SCRIPT,
}: PasteTableOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stillId = useId().replace(/[^\w-]/g, '');
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState<PasteTableUi>(END_UI);
  const [notice, setNotice] = useState<string | null>(null);
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, motion ? spec : null, {
    label: 'paste a table',
    waitForEntrance: false,
  });
  const show = (next: PasteTableUi) => {
    setUi(next);
    setNotice(null);
  };
  const showEnd = () => {
    project.showEnd();
    show(END_UI);
  };
  const restore = async (checkpoint: DemoCheckpoint) => {
    await project.applyCheckpoint(checkpoint);
    flushSync(() => show(uiFromCheckpoint(checkpoint.ui)));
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
      paste: ({ text }) => setUi((current) => ({ ...current, pasted: text })),
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: PASTE_TABLE_ID, label, autoplay, timing },
  );
  const panel = (
    <PasteTablePanel
      ui={ui}
      project={project.project}
      undoLabel={project.undoLabel}
      onUndo={project.undo}
      onUi={(next) => {
        setUi(next);
        setNotice(null);
      }}
      notice={notice ?? project.refusal}
      onSubmit={() => {
        const reading = readPastedTable(ui.pasted);
        if (!reading.ok) {
          setNotice(reading.message);
          return;
        }
        if (ui.mode !== 'replace') {
          setNotice(
            'This demo replaces data in its existing chart. Choose Replace data · keep this design, or start a new chart in the editor.',
          );
          return;
        }
        const result = project.apply(replacementCall(ui.pasted, ui.mapping));
        if (result.ok) show(START_UI);
      }}
    />
  );
  const chartState = motion ? live.state : 'waiting';
  const drawn = hydrated && chartState === 'drawn';
  const still = useMemo(
    () => (
      <div role="img" aria-label={stillAlt(project.project)}>
        {(['narrow', 'wide'] as const).map((id) => (
          <div
            key={id}
            data-still={id}
            dangerouslySetInnerHTML={{
              __html: staticSvg(project.project, {
                width: STILL_WIDTHS[id],
                height: SIZES.drawn[id],
                chromeLayout: 'subtract',
                idPrefix: `paste-${stillId}-${id}`,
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
    showEnd,
    showResult: (index: number) => restore(chapterResult(PASTE_TABLE_SCRIPT, END, index)),
    showStart: (index: number) => restore(PASTE_TABLE_SCRIPT[index].checkpoint),
  };
}
