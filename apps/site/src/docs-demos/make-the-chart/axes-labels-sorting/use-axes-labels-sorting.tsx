import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { measureParts } from '../../../components/landing/refine/refine-targets';
import {
  bindField,
  DemoStill,
  PartTargets,
  playCalls,
  STILL_WIDTHS,
  StillNote,
  type TargetBox,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
} from '../../../demo';
import type { DemoCheckpoint, DemoScript, DemoTiming } from '../../../demo/authoring';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor, staticSvg } from '../../../lib/studio-demo';
import { AXES_ID, AXES_SCRIPT, END_CALLS, END_UI } from './axes-labels-sorting';
import { AxesPanel } from './axes-labels-sorting-panels';
import { fieldCall, fieldValue, start, stillAlt } from './axes-labels-sorting-project';
import { type AxesUi, START_UI, uiFromCheckpoint } from './axes-labels-sorting-ui';

export type AxesOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext('axes-labels-sorting', () => 1000);
const end = () => playCalls(start(), END_CALLS, context());
const END = { calls: END_CALLS, ui: END_UI };
export function useAxesLabelsSorting({
  label = AXES_ID,
  autoplay = false,
  timing,
  script = AXES_SCRIPT,
}: AxesOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^\w-]/g, '');
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState<AxesUi>(uiFromCheckpoint(END_UI));
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const spec = useMemo(
    () => ({ ...specFor(project.project), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, motion ? spec : null, {
    label: 'axes, labels and sorting',
    waitForEntrance: false,
    interaction: 'select',
    onSelect: (part) => {
      if (part.type === 'axis' && part.axis !== 'y2') setUi({ section: part.axis });
    },
  });
  const restore = async (checkpoint: DemoCheckpoint) => {
    const next = uiFromCheckpoint(checkpoint.ui);
    await project.applyCheckpoint(checkpoint);
    flushSync(() => setUi(next));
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
        setUi(START_UI);
      },
      showEnd,
      type: bindField(project, (element) => element.dataset.field ?? null),
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: AXES_ID, label, autoplay, timing },
  );
  const panel = (
    <div>
      <AxesPanel
        project={project.project}
        ui={ui}
        draft={project.draftValue}
        undo={project.undoLabel}
        onUndo={project.undo}
        onSection={(section) => setUi({ section })}
        onDraft={project.draft}
        onCommit={project.commit}
        onApply={project.apply}
      />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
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
                idPrefix: `w9-${id}-${size}`,
              }),
            }}
          />
        ))}
      </div>
    ),
    [project.project, id],
  );
  const [box, setBox] = useState<TargetBox | null>(null);
  useLayoutEffect(() => {
    // Both the static SVG and the live SVG are replaced after a project redraw.
    if (!stage.current || (!drawn && !still)) return;
    const svg =
      drawn && live.draws > 0
        ? host.current?.querySelector('svg')
        : stage.current.querySelector('svg');
    const measured = measureParts(stage.current, svg ?? null, [{ kind: 'axis', axis: 'x' }]);
    setBox(measured['axis:x'] ?? null);
  }, [still, drawn, live.draws]);
  const chart = (
    <div
      ref={stage}
      className="demo-stage relative"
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
      <PartTargets
        label="Chart parts"
        targets={[
          {
            id: 'x',
            name: 'Select the horizontal axis',
            box: box ?? { left: 24, top: 270, width: 220, height: 28 },
            onPress: () => setUi({ section: 'x' }),
            pressable: true,
          },
        ]}
      />
      <StillNote failed={state === 'failed'} />
    </div>
  );
  return {
    rootRef,
    player,
    panel,
    chart,
    chartFailed: state === 'failed',
    showResult: (index: number) => restore(chapterResult(AXES_SCRIPT, END, index)),
    showStart: (index: number) => restore(AXES_SCRIPT[index].checkpoint),
    showEnd,
  };
}
