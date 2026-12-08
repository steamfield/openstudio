import { useMemo, useRef, useState } from 'react';
import { playCalls, useDemo, useDemoProject, useLiveChart } from '../../../demo';
import type { DemoCheckpoint, DemoScript, DemoTiming } from '../../../demo/authoring';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor } from '../../../lib/studio-demo';
import {
  CHECK_COLUMNS_END_CALLS,
  CHECK_COLUMNS_END_UI,
  CHECK_COLUMNS_ID,
  CHECK_COLUMNS_SCRIPT,
  READ_NUMBER,
} from './check-columns';
import { CheckColumnsPanel } from './check-columns-panels';
import { start } from './check-columns-project';
import { type CheckColumnsUi, START_UI, uiFromCheckpoint } from './check-columns-ui';

export type CheckColumnsOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext('check-columns', () => 1000);
const end = () => playCalls(start(), CHECK_COLUMNS_END_CALLS, context());
const END = { calls: CHECK_COLUMNS_END_CALLS, ui: CHECK_COLUMNS_END_UI };
const SIZES = { host: { narrow: 400, wide: 400 }, drawn: { narrow: 400, wide: 400 } };
export function useCheckColumns({
  label = CHECK_COLUMNS_ID,
  autoplay = false,
  timing,
  script = CHECK_COLUMNS_SCRIPT,
}: CheckColumnsOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState<CheckColumnsUi>(START_UI);
  const project = useDemoProject({
    start,
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const spec = useMemo(
    () => ({ ...specFor(project.project), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, spec, {
    label: 'check columns',
    waitForEntrance: false,
  });
  const restore = async (checkpoint: DemoCheckpoint) => {
    const next = uiFromCheckpoint(checkpoint.ui);
    await project.applyCheckpoint(checkpoint);
    setUi(next);
  };
  const showEnd = () => {
    project.showEnd();
    setUi(START_UI);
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
      },
      settle: live.settle,
    },
    { id: CHECK_COLUMNS_ID, label, autoplay, timing },
  );
  const showResult = async (index: number) => {
    await restore(chapterResult(CHECK_COLUMNS_SCRIPT, END, index));
    setUi({ card: index === 0 ? 'Year' : index === 1 ? 'Visitors' : null });
  };
  const showStart = (index: number) => restore(CHECK_COLUMNS_SCRIPT[index].checkpoint);
  const panel = (
    <div>
      <CheckColumnsPanel
        project={project.project}
        ui={
          player.playing
            ? {
                card:
                  player.chapterIndex === 0
                    ? 'Year'
                    : player.chapterIndex === 1
                      ? 'Visitors'
                      : null,
              }
            : ui
        }
        undo={project.undoLabel}
        onUndo={project.undo}
        onData={() => setUi(START_UI)}
        onNumber={() => project.apply(READ_NUMBER)}
        onRead={(type) =>
          project.apply({ name: 'data.setColumnType', input: { column: 'Year', type } })
        }
      />
      {project.refusal && <p role="alert">{project.refusal}</p>}
    </div>
  );
  const state = live.state;
  const drawn = state === 'drawn';
  const chart = (
    <div
      className="demo-stage"
      style={{
        minHeight: 400,
      }}
    >
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div
          ref={host}
          className="demo-chart demo-live h-100"
          data-drawn={drawn ? '' : undefined}
        />
      </div>
    </div>
  );
  return {
    sizes: SIZES,
    rootRef,
    player,
    panel,
    chart,
    chartFailed: state === 'failed',
    showResult,
    showStart,
    showEnd,
  };
}
