/**
 * The refine section's island: the energy-mix chart, mounted in select mode,
 * beside the fields for whichever part is selected on it. Clicking the title,
 * an axis or an area selects it through OpenChart's own selection, and the
 * fields change to that part's. The demo pointer plays REFINE_SCRIPT once.
 *
 * Server render, without JavaScript, under reduced motion and on a coarse
 * pointer before Play: the script's end state, with the build-time SVG
 * (children) standing in for the chart until the live one draws.
 */
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { partTargetName, REFINE_SAMPLE, REFINE_SCRIPT, refineCopy } from '../../../landing/refine';
import { sampleProject, specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { undoLabel } from './demo-history';
import { withoutFocusMove } from './keep-focus';
import { type PartTarget, PartTargets, type TargetBox } from './part-targets';
import { RefineFields } from './RefineFields';
import { elementFor, type Part, partFrom, partKey, seriesOf } from './refine-states';
import { measureParts } from './refine-targets';
import { UndoButton } from './UndoButton';
import { useDemoChart } from './use-demo-chart';
import { useRefineState } from './use-refine-state';
import './demo-desk.css';

/** Every part the demo has fields for: the title, both axes and each area. */
const PARTS: readonly Part[] = [
  { kind: 'title' },
  { kind: 'axis', axis: 'y' },
  { kind: 'axis', axis: 'x' },
  ...seriesOf(sampleProject(REFINE_SAMPLE)).map((name): Part => ({ kind: 'series', name })),
];

/** The accessible name of a part's press target. */
function targetName(part: Part): string {
  if (part.kind === 'title') return partTargetName.title;
  return part.kind === 'axis' ? partTargetName.axis(part.axis) : partTargetName.series(part.name);
}

/** The island. `children` is the build-time SVG of the end state. */
export function RefineDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const refine = useRefineState();
  const { history, selected, draft, refusal } = refine.state;
  const spec = useMemo(() => specFor(history.project), [history.project]);
  // The part the chart last reported or was told, so a selection made on the chart isn't sent back.
  const chartSelection = useRef<string | null>(null);

  const demoChart = useDemoChart(hostRef, spec, {
    interaction: 'select',
    label: 'The refine chart',
    selectedElement: selected ? elementFor(selected) : null,
    onSelect: (element) => {
      const part = partFrom(element);
      chartSelection.current = part ? partKey(part) : null;
      refine.select(part);
    },
    onDeselect: () => {
      chartSelection.current = null;
      refine.select(null);
    },
  });
  const { chart, draws } = demoChart;

  // Tells the chart about a selection made in the fields, once it has drawn.
  const chartState = demoChart.state;
  useEffect(() => {
    const mounted = chart.current;
    const key = selected ? partKey(selected) : null;
    if (!mounted || chartState !== 'drawn' || key === chartSelection.current) return;
    chartSelection.current = key;
    withoutFocusMove(() => mounted.select(selected ? elementFor(selected) : null));
  }, [chart, selected, chartState]);

  const [boxes, setBoxes] = useState<Record<string, TargetBox>>({});
  const measure = useCallback(() => {
    const root = rootRef.current;
    if (root) setBoxes(measureParts(root, hostRef.current?.querySelector('svg') ?? null, PARTS));
  }, []);
  useLayoutEffect(() => {
    if (draws > 0) measure();
  }, [draws, measure]);

  const handlers: DemoHandlers = {
    reset: refine.reset,
    showEnd: refine.showEnd,
    type: ({ element, text, complete }) => {
      const field = element.dataset.field;
      if (!field) return;
      if (complete) refine.commit(field, text);
      else refine.draft(field, text);
    },
    settle: async () => {
      await demoChart.whenDrawn();
      flushSync(measure);
    },
  };
  const player = useDemoPointer(rootRef, REFINE_SCRIPT, handlers, { label: 'refine' });

  const targets: PartTarget[] = PARTS.flatMap((part) => {
    const box = boxes[partKey(part)];
    return box
      ? [{ id: partKey(part), name: targetName(part), box, onPress: () => refine.select(part) }]
      : [];
  });
  const live = hydrated && demoChart.state === 'drawn';

  return (
    <div ref={rootRef} className="demo-desk">
      <div
        className="demo-stage"
        style={live && demoChart.drawnHeight > 0 ? { minHeight: demoChart.drawnHeight } : undefined}
      >
        {live ? null : <div className="demo-fallback">{children}</div>}
        <div ref={hostRef} className="demo-chart" data-drawn={live ? '' : undefined} />
        <StillNote failed={demoChart.state === 'failed'} />
      </div>
      <section className="demo-panel" aria-label={refineCopy.panelLabel}>
        <RefineFields
          project={history.project}
          selected={selected}
          draft={draft}
          refusal={refusal}
          disabled={!hydrated}
          onDraft={refine.draft}
          onCommit={refine.commit}
          onHighlight={refine.toggleHighlight}
        />
        <div className="demo-actions">
          <UndoButton label={undoLabel(history)} disabled={!hydrated} onUndo={refine.undo} />
          <DemoControl player={player} />
        </div>
      </section>
      {live ? <PartTargets targets={targets} label="Parts of the chart" /> : null}
      <DemoPointer player={player} />
    </div>
  );
}
