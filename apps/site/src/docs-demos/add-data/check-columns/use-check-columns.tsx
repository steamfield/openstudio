import { useId, useMemo, useRef, useState } from 'react';
import {
  DemoStill,
  playCalls,
  STILL_WIDTHS,
  StillNote,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
} from '../../../demo';
import type { DemoCheckpoint, DemoScript, DemoTiming } from '../../../demo/authoring';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor, staticSvg } from '../../../lib/studio-demo';
import {
  CHECK_COLUMNS_END_CALLS,
  CHECK_COLUMNS_END_UI,
  CHECK_COLUMNS_ID,
  CHECK_COLUMNS_SCRIPT,
  READ_NUMBER,
} from './check-columns';
import { CheckColumnsPanel } from './check-columns-panels';
import { start, stillAlt } from './check-columns-project';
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
export function useCheckColumns({
  label = CHECK_COLUMNS_ID,
  autoplay = false,
  timing,
  script = CHECK_COLUMNS_SCRIPT,
}: CheckColumnsOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^\w-]/g, '');
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState<CheckColumnsUi>(START_UI);
  const project = useDemoProject({
    start,
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const spec = useMemo(() => specFor(project.project), [project.project]);
  const live = useLiveChart(host, motion ? spec : null, {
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
  const state = motion ? live.state : 'waiting';
  const drawn = hydrated && state === 'drawn';
  const still = useMemo(
    () => (
      <div role="img" aria-label={stillAlt(project.project)}>
        {(['narrow', 'wide'] as const).map((size) => (
          <div
            key={size}
            data-still={size}
            dangerouslySetInnerHTML={{
              __html: staticSvg(project.project, {
                width: STILL_WIDTHS[size],
                idPrefix: `w5-${id}-${size}`,
              }),
            }}
          />
        ))}
      </div>
    ),
    [project.project, id],
  );
  const chart = (
    <div
      className="demo-stage"
      style={{
        minHeight: 320,
        ['--demo-still-wide-width' as string]: `${STILL_WIDTHS.wide}px`,
        ['--demo-still-narrow-width' as string]: `${STILL_WIDTHS.narrow}px`,
      }}
    >
      {!drawn && <DemoStill>{still}</DemoStill>}
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
      <StillNote failed={state === 'failed'} />
    </div>
  );
  return {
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
