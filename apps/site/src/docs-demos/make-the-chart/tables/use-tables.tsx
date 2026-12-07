import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { enterSearch, whenFiltered } from '../../../components/landing/tables/table-search';
import {
  boxWithin,
  type DemoCheckpoint,
  type DemoScript,
  type DemoTiming,
  PartTargets,
  playCalls,
  type TargetBox,
  useDemo,
  useDemoProject,
  useLiveChart,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor } from '../../../lib/studio-demo';
import { TablesPanel } from './tables-panels';
import { start, tableOf } from './tables-project';
import { COLUMN, TABLES_END_CALLS, TABLES_END_UI, TABLES_ID, TABLES_SCRIPT } from './tables-script';
import { START_UI, uiFromCheckpoint } from './tables-ui';

export type TablesOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext('docs-tables', () => 1000);
const end = () => playCalls(start(), TABLES_END_CALLS, context());
const END = { calls: TABLES_END_CALLS, ui: TABLES_END_UI };
const END_UI = uiFromCheckpoint(TABLES_END_UI);

const SIZES = { host: { narrow: 600, wide: 600 }, drawn: { narrow: 600, wide: 600 } };
export function useTables({
  label = TABLES_ID,
  autoplay = false,
  timing,
  script = TABLES_SCRIPT,
}: TablesOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState(END_UI);
  const [header, setHeader] = useState<TargetBox | null>(null);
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
    label: 'docs tables',
    waitForEntrance: false,
    interaction: 'select',
    onSelect: (element) => {
      if (element.type === 'column' && element.key === COLUMN)
        setUi((current) => ({ ...current, column: true, tab: 'refine' }));
    },
  });
  const restore = async (checkpoint: DemoCheckpoint) => {
    const next = uiFromCheckpoint(checkpoint.ui);
    await project.applyCheckpoint(checkpoint);
    flushSync(() => setUi(next));
  };
  const showEnd = () => {
    project.showEnd();
    setUi(END_UI);
  };
  const typedInto = useRef<HTMLInputElement | null>(null);
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        setUi(START_UI);
        typedInto.current = null;
      },
      showEnd,
      applyCheckpoint: async (checkpoint) => {
        typedInto.current = null;
        await restore(checkpoint);
        await live.settle();
      },
      type: ({ element, text }) => {
        if (element instanceof HTMLInputElement && element.type === 'search') {
          enterSearch(element, text);
          typedInto.current = element;
        }
      },
      settle: async (settling) => {
        if (host.current && typedInto.current)
          await whenFiltered(host.current, typedInto.current, settling);
        typedInto.current = null;
        await live.settle();
      },
    },
    { id: TABLES_ID, label, autoplay, timing },
  );
  const table = tableOf(project.project);
  const state = live.state;
  const drawn = state === 'drawn';
  // The proxy covers the drawn header in the live table.
  useLayoutEffect(() => {
    const root = stage.current;
    if (!root || !table || !drawn || live.draws === 0) {
      setHeader(null);
      return;
    }
    const measure = () => {
      const candidates = [...(host.current?.querySelectorAll('[role="columnheader"], th') ?? [])];
      const element = candidates.find(
        (node) =>
          node.textContent?.trim().toLowerCase() === COLUMN.toLowerCase() &&
          node.getBoundingClientRect().width > 0,
      );
      setHeader(element ? boxWithin(root, element.getBoundingClientRect()) : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [table, drawn, live.draws]);
  const chart = (
    <div ref={stage} className="demo-stage relative" style={{ minHeight: 600 }}>
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
      {header && table ? (
        <PartTargets
          label="Table column"
          targets={[
            {
              id: COLUMN,
              name: `Select column ${COLUMN}`,
              box: header,
              pressable: true,
              onPress: () => setUi((current) => ({ ...current, column: true, tab: 'refine' })),
            },
          ]}
        />
      ) : null}
    </div>
  );
  const panel = (
    <div className="max-h-128 overflow-y-auto">
      <TablesPanel
        project={project.project}
        ui={ui}
        undo={project.undoLabel}
        onUndo={project.undo}
        onUi={setUi}
        onApply={project.apply}
        onShowAs={(visualization) =>
          project.apply({
            name: 'tableColumn.setCellVisualization',
            input: { ref: `column:${COLUMN}`, columnIndex: 3, visualization },
          })
        }
      />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </div>
  );
  return {
    sizes: SIZES,
    rootRef,
    player,
    panel,
    chart,
    chartFailed: state === 'failed',
    showEnd,
    showStart: (index: number) => restore(TABLES_SCRIPT[index].checkpoint),
    showResult: (index: number) => restore(chapterResult(TABLES_SCRIPT, END, index)),
  };
}
