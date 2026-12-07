import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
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
import { readPastedTable } from '../../../lib/studio-data';
import { specFor } from '../../../lib/studio-demo';
import {
  PASTE_TABLE_END_CALLS,
  PASTE_TABLE_END_UI,
  PASTE_TABLE_ID,
  PASTE_TABLE_SCRIPT,
} from './paste-a-table';
import { PasteTablePanel } from './paste-a-table-panels';
import { context, fieldCall, fieldValue, replacementCall, start } from './paste-a-table-project';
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
const SIZES = { phone: 320, host: { narrow: 320, wide: 640 }, drawn: { narrow: 320, wide: 640 } };

export function usePasteTable({
  label = PASTE_TABLE_ID,
  autoplay = false,
  timing,
  script = PASTE_TABLE_SCRIPT,
}: PasteTableOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState<PasteTableUi>(END_UI);
  const [notice, setNotice] = useState<string | null>(null);
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, spec, {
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
  const chartState = live.state;
  const drawn = chartState === 'drawn';
  const chart = (
    <div
      className="demo-stage"
      style={{
        ...chartHeightStyle(SIZES),
        ['--demo-stacked-overflow' as string]: '0px',
      }}
    >
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
    </div>
  );
  return {
    sizes: SIZES,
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
