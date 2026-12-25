import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { measureParts } from '../../../components/landing/refine/refine-targets';
import {
  bindField,
  PartTargets,
  playCalls,
  useDemo,
  useDemoProject,
  useLiveChart,
  useMeasuredStage,
} from '../../../demo';
import type { DemoCheckpoint, DemoScript, DemoTiming } from '../../../demo/authoring';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor } from '../../../lib/studio-demo';
import { AXES_ID, AXES_SCRIPT, END_CALLS, END_UI } from './axes-labels-sorting';
import { AxesPanel } from './axes-labels-sorting-panels';
import { chartDescription, fieldCall, fieldValue, start } from './axes-labels-sorting-project';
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
const SIZES = { host: { narrow: 400, wide: 400 }, drawn: { narrow: 400, wide: 400 } };
const readParts = (stage: HTMLElement, svg: SVGSVGElement | null) =>
  measureParts(stage, svg, [{ kind: 'axis', axis: 'x' }]);
export function useAxesLabelsSorting({
  label = AXES_ID,
  autoplay = false,
  timing,
  script = AXES_SCRIPT,
}: AxesOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState<AxesUi>(uiFromCheckpoint(END_UI));
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, spec, {
    label: 'axes, labels and sorting',
    waitForEntrance: false,
    interaction: 'select',
    onSelect: (part) => {
      if (part.type === 'axis' && (part.axis === 'x' || part.axis === 'y'))
        setUi({ section: part.axis });
    },
  });
  const { stageRef, boxes, measure } = useMeasuredStage(host, live.draws, readParts, {});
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
        flushSync(measure);
      },
      settle: async () => {
        await live.settle();
        flushSync(measure);
      },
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
  const state = live.state;
  const drawn = state === 'drawn';
  const box = boxes['axis:x'];
  const chart = (
    <section
      ref={stageRef}
      aria-label={chartDescription(project.project)}
      className="demo-stage relative"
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
      <PartTargets
        label="Chart parts"
        targets={[
          {
            id: 'x',
            name: 'Select the horizontal axis',
            box: box ?? { left: 0, top: 0, width: 1, height: 1 },
            onPress: () => setUi({ section: 'x' }),
            pressable: true,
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
    chartFailed: state === 'failed',
    showResult: (index: number) => restore(chapterResult(AXES_SCRIPT, END, index)),
    showStart: (index: number) => restore(AXES_SCRIPT[index].checkpoint),
    showEnd,
  };
}
