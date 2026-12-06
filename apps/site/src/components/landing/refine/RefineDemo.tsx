/**
 * The refine section's island: the energy-mix chart, mounted in select mode,
 * beside the fields for whichever part is selected on it. Clicking the title,
 * an axis or a line selects it through OpenChart's own selection, and the
 * fields change to that part's. The demo pointer plays REFINE_SCRIPT once.
 *
 * Server render, without JavaScript and under reduced motion: the script's
 * end state, with the build-time SVG (children) standing in for the chart
 * until the live one draws. Every pointer autoplays with a travelling arrow.
 */
import { type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  partTargetName,
  REFINE_CHART_SIZES,
  REFINE_PHONE_HEIGHT,
  REFINE_SCRIPT,
  refineCopy,
} from '../../../landing/refine';
import { seriesNames } from '../../../lib/studio-data';
import { specFor } from '../../../lib/studio-demo';
import { DemoDesk } from '../../shared/DemoDesk';
import { undoLabel } from '../../shared/demo-history';
import { type DemoHandlers, useDemoPointer } from '../../shared/demo-pointer';
import type { PartTarget, TargetBox } from '../../shared/part-targets';
import { legendForEndLabels } from '../../shared/pinned-chart/compact-spec';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { useMeasuredStage } from '../../shared/use-measured-stage';
import { PHONE_QUERY, STACKED_QUERY, useMediaQuery } from '../../shared/use-media-query';
import { compactSpec } from './compact-spec';
import { withoutFocusMove } from './keep-focus';
import { RefineFields } from './RefineFields';
import { elementFor, type Part, partFrom, partKey, refineStart } from './refine-states';
import { measureParts } from './refine-targets';
import { useRefineState } from './use-refine-state';

/** A 200px drawing leaves room for a touch field above the phone keyboard. */
const PINNED_MIN_HEIGHT = 200;

/** Every part the demo has fields for: the title, both axes and each line. */
const PARTS: readonly Part[] = [
  { kind: 'title' },
  { kind: 'axis', axis: 'y' },
  { kind: 'axis', axis: 'x' },
  ...seriesNames(refineStart().history.project).map((name): Part => ({ kind: 'series', name })),
];

/** The accessible name of a part's press target. */
function targetName(part: Part): string {
  if (part.kind === 'title') return partTargetName.title;
  return part.kind === 'axis' ? partTargetName.axis(part.axis) : partTargetName.series(part.name);
}

/** Each part's press target box on the drawn chart. */
function readParts(stage: HTMLElement, svg: SVGSVGElement | null): Record<string, TargetBox> {
  return measureParts(stage, svg, PARTS);
}

/** The island. `children` is the build-time stills of the end state (`demoStills`). */
export function RefineDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const refine = useRefineState();
  const { history, selected, draft, refusal } = refine.state;
  const phone = useMediaQuery(PHONE_QUERY, false);
  const spec = useMemo(() => specFor(refine.project), [refine.project]);
  const compact = useCallback((height: number) => compactSpec(spec, height), [spec]);
  // The part the chart last reported or was told, so a selection made on the chart isn't sent back.
  const chartSelection = useRef<string | null>(null);

  const mainSpec = useMemo(
    () => (phone ? legendForEndLabels(compact(REFINE_PHONE_HEIGHT)) : spec),
    [phone, compact, spec],
  );
  const live = useLiveChart(hostRef, hydrated ? mainSpec : null, {
    interaction: 'select',
    label: 'refine',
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
  const { chart, draws } = live;

  // Tells the chart about a selection made in the fields, once it has drawn.
  const chartState = live.state;
  useEffect(() => {
    const mounted = chart.current;
    const key = selected ? partKey(selected) : null;
    if (!mounted || chartState !== 'drawn' || key === chartSelection.current) return;
    chartSelection.current = key;
    withoutFocusMove(() => mounted.select(selected ? elementFor(selected) : null));
  }, [chart, selected, chartState]);

  const { stageRef, boxes, drawnHeight, measure } = useMeasuredStage(hostRef, draws, readParts, {});

  const handlers: DemoHandlers = {
    reset: () => {
      refine.reset();
      if (docked) refine.select({ kind: 'title' });
    },
    showEnd: refine.showEnd,
    type: ({ element, text, complete }) => {
      const field = element.dataset.field;
      if (!field) return;
      if (complete) refine.commit(field, text);
      else refine.draft(field, text);
    },
    settle: async () => {
      await live.settle();
      flushSync(measure);
    },
  };
  const docked = useMediaQuery(STACKED_QUERY, false);
  const player = useDemoPointer(rootRef, REFINE_SCRIPT, handlers, {
    label: 'refine',
    dock: { stageRef, docked, wholeIsland: true },
  });

  // The title stays editable when a stacked chart has no selected part.
  const fieldPart: Part | null = selected ?? (docked ? { kind: 'title' } : null);

  const targets: PartTarget[] = PARTS.flatMap((part) => {
    const box = boxes[partKey(part)];
    return box
      ? [{ id: partKey(part), name: targetName(part), box, onPress: () => refine.select(part) }]
      : [];
  });

  return (
    <DemoDesk
      rootRef={rootRef}
      stageRef={stageRef}
      hostRef={hostRef}
      minimumPinnedHeight={PINNED_MIN_HEIGHT}
      compactSpec={compact}
      sizes={REFINE_CHART_SIZES}
      hydrated={hydrated}
      chartState={live.state}
      drawnHeight={docked ? 0 : drawnHeight}
      targets={targets}
      panelLabel={refineCopy.panelLabel}
      fields={
        <RefineFields
          project={history.project}
          selected={fieldPart}
          draft={draft}
          refusal={refusal}
          disabled={!hydrated}
          stacked={docked}
          onDraft={refine.draft}
          onCommit={refine.commit}
          onHighlight={refine.toggleHighlight}
        />
      }
      undoLabel={undoLabel(history)}
      onUndo={refine.undo}
      player={player}
    >
      {children}
    </DemoDesk>
  );
}
