/**
 * The annotate section's island: the revenue chart, mounted in edit mode,
 * beside the Annotate fields. Clicking a line highlights its company; a click
 * on Amazon's 2024 point adds a note there; the note's Text field rewrites it; and the
 * note can be dragged on the chart, each drop recorded as the editor records
 * one (`canvas.edit`, "Move the note …"). The demo pointer plays
 * ANNOTATE_SCRIPT once, ending with a drag of the note to open space.
 *
 * Server render, without JavaScript and under reduced motion: the script's
 * end state, with the build-time SVG (children) standing in for the chart
 * until the live one draws. Every pointer autoplays with a travelling arrow.
 */
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  ANNOTATE_PHONE_HEIGHT,
  ANNOTATE_SAMPLE,
  ANNOTATE_SCRIPT,
  ANNOTATE_SERIES,
  ANNOTATE_STILL_SIZES,
  annotateCopy,
  annotateTargetName,
} from '../../../landing/annotate';
import { highlightedSeries, seriesNames } from '../../../lib/studio-data';
import { sampleProject, specFor } from '../../../lib/studio-demo';
import { DemoDesk } from '../../shared/DemoDesk';
import { undoLabel } from '../../shared/demo-history';
import { COARSE_POINTER_QUERY, type DemoHandlers, useDemoPointer } from '../../shared/demo-pointer';
import type { PartTarget } from '../../shared/part-targets';
import { legendForEndLabels } from '../../shared/pinned-chart/compact-spec';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { useMeasuredStage } from '../../shared/use-measured-stage';
import {
  PHONE_QUERY,
  STACKED_QUERY,
  useMediaQuery,
  WIDE_STACK_QUERY,
} from '../../shared/use-media-query';
import { useMotionTools } from '../../shared/use-motion-tools';
import { AnnotateFields } from './AnnotateFields';
import { noteOf } from './annotate-states';
import { type AnnotateBoxes, measureAnnotateTargets, pointTargetSize } from './annotate-targets';
import { compactSpec } from './compact-spec';
import { useAnnotateState } from './use-annotate-state';
import { useNoteDrag } from './use-note-drag';

/** The companies, in the sample's order. */
const SERIES = seriesNames(sampleProject(ANNOTATE_SAMPLE));

/** The still sizes used by the server render. */
export { ANNOTATE_STILL_SIZES } from '../../../landing/annotate';

/** The island. `children` is the build-time stills of the end state (`demoStills`). */
export function AnnotateDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const docked = useMediaQuery(STACKED_QUERY, false);
  const wideStack = useMediaQuery(WIDE_STACK_QUERY, false);
  const pointSize = pointTargetSize(useMediaQuery(COARSE_POINTER_QUERY, false));
  const tools = useMotionTools('the annotate demo');
  const annotate = useAnnotateState();
  const { history, draft, refusal } = annotate.state;
  const note = noteOf(history.project);
  const phone = useMediaQuery(PHONE_QUERY, false);
  const spec = useMemo(
    () => specFor(history.project, wideStack ? { chromeLayout: 'subtract' } : {}),
    [history.project, wideStack],
  );
  const compact = useCallback(
    (height: number) => compactSpec(spec, height, note?.id ?? null, draft),
    [spec, note?.id, draft],
  );
  const latestProject = useRef(history.project);
  useLayoutEffect(() => {
    latestProject.current = history.project;
  });

  const mainSpec = useMemo(
    () => (phone ? legendForEndLabels(compact(ANNOTATE_PHONE_HEIGHT)) : spec),
    [phone, compact, spec],
  );
  const live = useLiveChart(hostRef, hydrated ? mainSpec : null, {
    interaction: 'edit',
    label: 'annotate',
    onSelect: (element) => {
      if (element.type === 'series' && element.series !== null) annotate.highlight(element.series);
    },
    onEdit: annotate.canvasEdit,
  });
  const { chart, draws } = live;

  const readTargets = useCallback(
    (stage: HTMLElement, svg: SVGSVGElement | null): AnnotateBoxes => {
      const noteId = noteOf(latestProject.current)?.id ?? null;
      const layout = chart.current?.layout ?? null;
      return measureAnnotateTargets(stage, svg, layout, ANNOTATE_SERIES, noteId, pointSize);
    },
    [chart, pointSize],
  );
  const { stageRef, boxes, drawnHeight, measure } = useMeasuredStage(
    hostRef,
    draws,
    readTargets,
    {},
  );

  const handlers: DemoHandlers = {
    reset: () => {
      drag.cancel();
      annotate.reset();
    },
    showEnd: () => {
      drag.cancel();
      annotate.showEnd();
    },
    type: ({ text, complete }) => {
      if (complete) annotate.commitText(text);
      else annotate.draft(text);
    },
    settle: async () => {
      await drag.whenIdle();
      await live.settle();
      flushSync(measure);
    },
  };
  const player = useDemoPointer(rootRef, ANNOTATE_SCRIPT, handlers, {
    label: 'annotate',
    dock: { stageRef, docked, wholeIsland: true },
  });
  const drag = useNoteDrag({
    chart,
    host: hostRef,
    tools,
    player,
    onDrop: annotate.dropNote,
  });

  const targets: PartTarget[] = [];
  if (boxes.line) {
    targets.push({
      id: 'line',
      name: annotateTargetName.highlight(ANNOTATE_SERIES),
      box: boxes.line,
      onPress: () => annotate.highlight(ANNOTATE_SERIES),
    });
  }
  if (boxes.point && !note) {
    targets.push({
      id: 'point',
      name: annotateTargetName.point(ANNOTATE_SERIES),
      box: boxes.point,
      onPress: annotate.addNote,
      pressable: true,
    });
  }
  if (boxes.note && note) {
    targets.push({
      id: 'note',
      name: annotateTargetName.note,
      box: boxes.note,
      onPress: () => drag.start(history.project),
    });
  }

  return (
    <DemoDesk
      rootRef={rootRef}
      stageRef={stageRef}
      hostRef={hostRef}
      compactSpec={compact}
      sizes={ANNOTATE_STILL_SIZES}
      hydrated={hydrated}
      chartState={live.state}
      drawnHeight={docked ? 0 : drawnHeight}
      targets={targets}
      panelLabel={annotateCopy.panelLabel}
      fields={
        <AnnotateFields
          series={SERIES}
          highlighted={highlightedSeries(history.project)}
          note={note}
          draft={draft}
          refusal={refusal}
          disabled={!hydrated}
          stacked={docked}
          onHighlight={annotate.toggleHighlight}
          onDraft={annotate.draft}
          onCommit={annotate.commitText}
        />
      }
      undoLabel={undoLabel(history)}
      onUndo={annotate.undo}
      player={player}
    >
      {children}
    </DemoDesk>
  );
}
