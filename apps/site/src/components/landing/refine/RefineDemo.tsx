/**
 * The refine section's island: the energy-mix chart, mounted in select mode,
 * beside the fields for whichever part is selected on it. Clicking the title,
 * an axis or a line selects it through OpenChart's own selection, and the
 * fields change to that part's. The demo pointer plays REFINE_SCRIPT once.
 *
 * Server render, without JavaScript and under reduced motion: the script's
 * end state, with the build-time SVG (children) standing in for the chart
 * until the live one draws. Autoplay uses a travelling arrow on touch and desktop.
 */

import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  bindField,
  DemoDesk,
  type DemoHandlers,
  type PartTarget,
  PHONE_QUERY,
  STACKED_QUERY,
  type TargetBox,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMeasuredStage,
  useMediaQuery,
} from '../../../demo';
import {
  partTargetName,
  REFINE_CHART_SIZES,
  REFINE_PHONE_HEIGHT,
  REFINE_SCRIPT,
  refineCopy,
} from '../../../landing/refine';
import { highlightedSeries, seriesNames, titleOf } from '../../../lib/studio-data';
import { type OperationCall, type StudioProject, specFor } from '../../../lib/studio-demo';
import { compactSpec } from './compact-spec';
import { RefineFields } from './RefineFields';
import {
  axisTitleOf,
  elementFor,
  type Part,
  partFrom,
  partKey,
  refineContext,
  refineEnd,
  refineStart,
} from './refine-states';
import { measureParts } from './refine-targets';

function fieldCall(_project: StudioProject, key: string, text: string): OperationCall | null {
  if (key === 'title') return { name: 'text.set', input: { key, text } };
  if (key === 'axis:x' || key === 'axis:y')
    return {
      name: 'axis.setTitle',
      input: { axis: key === 'axis:x' ? 'x' : 'y', title: text },
    };
  return null;
}

function fieldValue(project: StudioProject, key: string): string | undefined {
  if (key === 'title') return titleOf(project);
  if (key === 'axis:x' || key === 'axis:y')
    return axisTitleOf(project, key === 'axis:x' ? 'x' : 'y');
  return undefined;
}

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
  const phone = useMediaQuery(PHONE_QUERY, false);
  const refine = useDemoProject({
    start: () => refineStart().history.project,
    end: () => refineEnd().history,
    context: refineContext,
    fieldCall,
    fieldValue,
  });
  const { history, draftValue, refusal } = refine;
  const draft = draftValue ? { field: draftValue.key, text: draftValue.text } : null;
  const [selected, setSelected] = useState<Part | null>(() => refineEnd().selected);
  const select = (part: Part | null) => {
    refine.clearDraft();
    setSelected(part);
  };
  const spec = useMemo(() => specFor(refine.project), [refine.project]);
  const compact = useCallback(
    (height: number) => compactSpec(spec, height, phone ? 'phone' : 'tablet'),
    [spec, phone],
  );
  const mainSpec = useMemo(
    () => (phone ? compact(REFINE_PHONE_HEIGHT) : spec),
    [phone, compact, spec],
  );
  // The part the chart last reported or was told, so a selection made on the chart isn't sent back.
  const chartSelection = useRef<string | null>(selected ? partKey(selected) : null);

  const live = useLiveChart(hostRef, hydrated ? mainSpec : null, {
    interaction: 'select',
    label: 'refine',
    selectedElement: selected ? elementFor(selected) : null,
    onSelect: (element) => {
      const part = partFrom(element);
      chartSelection.current = part ? partKey(part) : null;
      select(part);
    },
    onDeselect: () => {
      chartSelection.current = null;
      select(null);
    },
  });
  const { chart, draws } = live;

  // Tells the chart about a selection made in the fields, once it has drawn.
  const chartState = live.state;
  useLayoutEffect(() => {
    const mounted = chart.current;
    const key = selected ? partKey(selected) : null;
    if (!mounted || chartState !== 'drawn' || key === chartSelection.current) return;
    chartSelection.current = key;
    mounted.select(selected ? elementFor(selected) : null, { focus: false });
  }, [chart, selected, chartState]);

  const { stageRef, boxes, drawnHeight, measure } = useMeasuredStage(hostRef, draws, readParts, {});

  const handlers: DemoHandlers = {
    reset: () => {
      refine.reset();
      setSelected(docked ? { kind: 'title' } : null);
    },
    showEnd: () => {
      refine.showEnd();
      setSelected(refineEnd().selected);
    },
    type: bindField(refine, (element) => element.dataset.field ?? null),
    settle: async () => {
      await live.settle();
      flushSync(measure);
    },
  };
  const docked = useMediaQuery(STACKED_QUERY, false);
  const player = useDemo(rootRef, REFINE_SCRIPT, handlers, {
    label: 'refine',
    id: 'landing/refine',
    dock: { stageRef, docked, wholeIsland: true },
  });

  // The title stays editable when a stacked chart has no selected part.
  const fieldPart: Part | null = selected ?? (docked ? { kind: 'title' } : null);

  const targets: PartTarget[] = PARTS.flatMap((part) => {
    const box = boxes[partKey(part)];
    return box
      ? [{ id: partKey(part), name: targetName(part), box, onPress: () => select(part) }]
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
          onDraft={refine.draft}
          onCommit={(field, text) => {
            refine.draft(field, text);
            refine.commit(field);
          }}
          onHighlight={(series) =>
            refine.apply((project) => ({
              name: 'colors.setHighlight',
              input: { values: highlightedSeries(project).includes(series) ? [] : [series] },
            }))
          }
        />
      }
      undoLabel={refine.undoLabel}
      restingUndoLabel={refineEnd().history.past.at(-1)?.label ?? null}
      onUndo={refine.undo}
      player={player}
    >
      {children}
    </DemoDesk>
  );
}
