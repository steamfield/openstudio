/** W6 copies the condition builder and missing-column refusal from
 * apps/web/src/steps/data/FilterRows.tsx. D6 does not check this copied label;
 * filter-copy.test.ts pins the editor template and this first-condition message.
 */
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
import { demoContext, specFor } from '../../../lib/studio-demo';
import { END_CALLS, END_UI, SHAPE_ID, SHAPE_SCRIPT } from './shape-your-data';
import { ShapePanel } from './shape-your-data-panels';
import { start } from './shape-your-data-project';
import { type ShapeUi, START_UI, uiFromCheckpoint } from './shape-your-data-ui';

export type ShapeOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext(SHAPE_ID, () => 1000);
const end = () => playCalls(start(), END_CALLS, context());
const END: DemoCheckpoint = { calls: END_CALLS, ui: END_UI };
const SIZES = { phone: 320, host: { narrow: 320, wide: 540 }, drawn: { narrow: 320, wide: 540 } };
export function useShapeYourData({
  label = SHAPE_ID,
  autoplay = false,
  timing,
  script = SHAPE_SCRIPT,
}: ShapeOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState<ShapeUi>(() => uiFromCheckpoint(END_UI));
  const [error, setError] = useState<string | null>(null);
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
  const live = useLiveChart(host, spec, {
    label: 'shape your data',
    waitForEntrance: false,
  });
  const show = (next: ShapeUi) => {
    setUi(next);
    setError(null);
  };
  const showEnd = () => {
    project.showEnd();
    show(uiFromCheckpoint(END_UI));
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
      type: ({ text }) => setUi((current) => ({ ...current, value: text })),
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: SHAPE_ID, label, autoplay, timing },
  );
  const panel = (
    <ShapePanel
      ui={ui}
      project={project.project}
      undoLabel={project.undoLabel}
      refusal={error ?? project.refusal}
      onUi={(next) => show(next)}
      onRemove={(id) => project.apply({ name: 'recipe.removeStep', input: { id } })}
      onUndo={project.undo}
      onApply={() => {
        if (!ui.column) {
          setError('Choose a column for condition 1.');
          return;
        }
        const conditions =
          ui.op === 'oneOf'
            ? [
                {
                  column: ui.column,
                  op: ui.op,
                  values: ui.value
                    .split('\n')
                    .map((value) => value.trim())
                    .filter(Boolean),
                },
              ]
            : ['isEmpty', 'isNotEmpty'].includes(ui.op)
              ? [{ column: ui.column, op: ui.op }]
              : [{ column: ui.column, op: ui.op, value: ui.value }];
        const existing = project.project.recipe.find((step) => step.kind === 'filter');
        const result = project.apply({
          name: 'recipe.setFilter',
          input: { ...(existing ? { id: existing.id } : {}), match: 'all', conditions },
        });
        if (result.ok) show({ ...ui, dialog: false });
      }}
    />
  );
  const drawn = live.state === 'drawn';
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
    chartFailed: live.state === 'failed',
    showResult: (index: number) => restore(chapterResult(SHAPE_SCRIPT, END, index)),
    showStart: (index: number) => restore(SHAPE_SCRIPT[index].checkpoint),
    showEnd,
  };
}
