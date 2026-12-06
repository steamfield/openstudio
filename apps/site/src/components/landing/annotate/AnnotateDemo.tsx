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
 * until the live one draws. Autoplay uses a travelling arrow on touch and desktop.
 */

import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  bindField,
  COARSE_POINTER_QUERY,
  DemoDesk,
  type DemoHandlers,
  legendForEndLabels,
  type PartTarget,
  PHONE_QUERY,
  STACKED_QUERY,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMeasuredStage,
  useMediaQuery,
  WIDE_STACK_QUERY,
} from '../../../demo';
import {
  ANNOTATE_PHONE_HEIGHT,
  ANNOTATE_SAMPLE,
  ANNOTATE_SCRIPT,
  ANNOTATE_SERIES,
  ANNOTATE_STILL_SIZES,
  annotateCopy,
  annotateTargetName,
  NOTE_DROP,
  NOTE_MOVE_STEP,
} from '../../../landing/annotate';
import { canvasEditCall, type NoteOffset } from '../../../lib/studio-annotate';
import { highlightedSeries, seriesNames } from '../../../lib/studio-data';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
  sampleProject,
  specFor,
} from '../../../lib/studio-demo';
import { AnnotateFields } from './AnnotateFields';
import {
  ADD_NOTE_CALL,
  annotateContext,
  annotateEnd,
  annotateStart,
  highlightCall,
  noteMoveCall,
  noteOf,
  noteTextCall,
} from './annotate-states';
import { type AnnotateBoxes, measureAnnotateTargets, pointTargetSize } from './annotate-targets';
import { compactSpec } from './compact-spec';
import { NOTE_DROP_ATTRIBUTES } from './note-drop';

function fieldCall(project: StudioProject, key: string, text: string): OperationCall | null {
  const note = noteOf(project);
  return key === 'note' && note ? noteTextCall(note.id, text) : null;
}
function fieldValue(project: StudioProject, key: string): string | undefined {
  return key === 'note' ? noteOf(project)?.text : undefined;
}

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
  const phone = useMediaQuery(PHONE_QUERY, false);
  const wideStack = useMediaQuery(WIDE_STACK_QUERY, false);
  const pointSize = pointTargetSize(useMediaQuery(COARSE_POINTER_QUERY, false));
  const canvasContext = useRef(demoContext('annotate-canvas'));
  const annotate = useDemoProject({
    start: () => annotateStart().history.project,
    end: () => annotateEnd().history,
    context: annotateContext,
    fieldCall,
    fieldValue,
  });
  const { history, refusal } = annotate;
  const draft = annotate.draftValue?.text ?? null;
  const highlight = (series: string) =>
    annotate.apply((project) => {
      const highlighted = highlightedSeries(project);
      const alone = highlighted.length === 1 && highlighted[0] === series;
      const call = alone ? null : highlightCall(series);
      if (!call) annotate.clearDraft();
      return call;
    });
  const addNote = () =>
    annotate.apply((project) => {
      if (noteOf(project)) {
        annotate.clearDraft();
        return null;
      }
      return ADD_NOTE_CALL;
    });
  const dropNote = (offset: NoteOffset) =>
    annotate.apply((project) => {
      const note = noteOf(project);
      if (!note || (note.offset.dx === offset.dx && note.offset.dy === offset.dy)) return null;
      return noteMoveCall(project, note.id, offset);
    });
  const note = noteOf(history.project);
  const spec = useMemo(() => specFor(history.project), [history.project]);
  const compact = useCallback(
    (height: number) => compactSpec(spec, height, note?.id ?? null, draft),
    [spec, note?.id, draft],
  );
  // The settled drawing and every drag frame use the same chart geometry.
  const stageSpec = useCallback(
    (project: StudioProject, draft: string | null = null) => {
      const spec = specFor(project, wideStack ? { chromeLayout: 'subtract' } : {});
      return phone
        ? legendForEndLabels(
            compactSpec(spec, ANNOTATE_PHONE_HEIGHT, noteOf(project)?.id ?? null, draft),
          )
        : spec;
    },
    [phone, wideStack],
  );
  const stageDraft = phone ? draft : null;
  const mainSpec = useMemo(
    () => stageSpec(history.project, stageDraft),
    [stageSpec, history.project, stageDraft],
  );
  const latestSpec = useRef(mainSpec);
  useLayoutEffect(() => {
    latestSpec.current = mainSpec;
  }, [mainSpec]);
  const latestProject = useRef(history.project);
  useLayoutEffect(() => {
    latestProject.current = history.project;
    hostRef.current?.removeAttribute(NOTE_DROP_ATTRIBUTES.x);
    hostRef.current?.removeAttribute(NOTE_DROP_ATTRIBUTES.y);
  }, [history.project]);

  const live = useLiveChart(hostRef, hydrated ? mainSpec : null, {
    interaction: 'edit',
    label: 'annotate',
    onSelect: (element) => {
      if (element.type === 'series' && element.series !== null) highlight(element.series);
    },
    onEdit: (transaction) =>
      annotate.apply((project) =>
        canvasEditCall(project, transaction, canvasContext.current.newId),
      ),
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

  // Measure the destination label itself: the engine can clamp automatic
  // placement and a native drag can also change the annotation's anchor.
  const dragOrigin = useRef<{
    project: StudioProject;
    id: string;
    from: NoteOffset;
    scale: number;
  } | null>(null);
  const dragOffset = useRef<NoteOffset | null>(null);
  const reportedDragFailure = useRef(false);
  const reportDragFailure = useCallback((reason: unknown) => {
    if (reportedDragFailure.current) return;
    reportedDragFailure.current = true;
    console.error('The annotate demo could not preview its note drag.', reason);
  }, []);
  const prepareDrag = useCallback(() => {
    const mounted = chart.current;
    const host = hostRef.current;
    const project = latestProject.current;
    const note = noteOf(project);
    if (!mounted || !host || !note) return;
    dragOrigin.current = null;
    host.removeAttribute(NOTE_DROP_ATTRIBUTES.x);
    host.removeAttribute(NOTE_DROP_ATTRIBUTES.y);
    let restore = false;
    try {
      const noteElement = () =>
        host.querySelector(
          `.oc-annotation-text[data-annotation-id="${CSS.escape(note.id)}"] .oc-annotation-label`,
        );
      const before = noteElement()?.getBoundingClientRect();
      if (!before) return;
      const destination = runOperation(
        project,
        noteMoveCall(project, note.id, NOTE_DROP),
        demoContext('preview'),
      );
      if (!destination.ok) {
        reportDragFailure(destination.message);
        return;
      }
      mounted.update({
        ...stageSpec(destination.project),
        animation: false,
      });
      restore = true;
      const after = noteElement()?.getBoundingClientRect();
      const svg = host.querySelector('svg');
      const scale = svg?.viewBox.baseVal.width
        ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width
        : 1;
      if (!after || !Number.isFinite(scale) || scale <= 0) {
        reportDragFailure('The note drawing has no measurable scale.');
        return;
      }
      const by = { x: after.left - before.left, y: after.top - before.top };
      const from = { dx: NOTE_DROP.dx - by.x / scale, dy: NOTE_DROP.dy - by.y / scale };
      if (!Number.isFinite(from.dx) || !Number.isFinite(from.dy)) {
        reportDragFailure('The note drawing has no finite position.');
        return;
      }
      dragOrigin.current = { project, id: note.id, from, scale };
      host.setAttribute(NOTE_DROP_ATTRIBUTES.x, String(by.x));
      host.setAttribute(NOTE_DROP_ATTRIBUTES.y, String(by.y));
    } catch (error) {
      reportDragFailure(error);
    } finally {
      if (restore)
        mounted.update({
          ...latestSpec.current,
          animation: false,
        });
    }
  }, [chart, stageSpec, reportDragFailure]);
  const clearDrag = () => {
    dragOrigin.current = null;
    dragOffset.current = null;
  };
  useEffect(() => {
    let cancelled = false;
    const project = history.project;
    const prepareAfterDraw = async () => {
      await live.settle();
      // Draw notifications precede OpenChart's per-frame transition. Leave
      // that transition in charge until its SVG relinquishes the drawing.
      while (
        !cancelled &&
        latestProject.current === project &&
        hostRef.current?.querySelector('svg')?.classList.contains('oc-transitioning')
      ) {
        await new Promise(requestAnimationFrame);
      }
      if (cancelled || latestProject.current !== project) return;
      prepareDrag();
      measure();
    };
    void prepareAfterDraw();
    return () => {
      cancelled = true;
    };
  }, [history.project, live.settle, prepareDrag, measure]);
  const handlers: DemoHandlers = {
    reset: () => {
      clearDrag();
      canvasContext.current = demoContext('annotate-canvas');
      annotate.reset();
    },
    showEnd: () => {
      clearDrag();
      canvasContext.current = demoContext('annotate-canvas');
      annotate.showEnd();
    },
    type: bindField(annotate, (element) => element.dataset.field ?? null),
    drag: ({ x, y, complete }) => {
      const origin = dragOrigin.current;
      if (!origin) return;
      const offset = {
        dx: origin.from.dx + x / origin.scale,
        dy: origin.from.dy + y / origin.scale,
      };
      if (!Number.isFinite(offset.dx) || !Number.isFinite(offset.dy)) {
        reportDragFailure('The drag frame has no finite note offset.');
        return;
      }
      dragOffset.current = offset;
      const moved = runOperation(
        origin.project,
        noteMoveCall(origin.project, origin.id, offset),
        demoContext('preview'),
      );
      if (!moved.ok) {
        reportDragFailure(moved.message);
        return;
      }
      chart.current?.update({
        ...stageSpec(moved.project),
        animation: false,
      });
      if (complete) {
        dropNote({ dx: Math.round(offset.dx), dy: Math.round(offset.dy) });
        clearDrag();
      }
    },
    settle: async () => {
      await live.settle();
      prepareDrag();
      await live.settle();
      flushSync(measure);
    },
  };
  const player = useDemo(rootRef, ANNOTATE_SCRIPT, handlers, {
    label: 'annotate',
    id: 'landing/annotate',
    dock: { stageRef, docked, wholeIsland: true },
  });
  useLayoutEffect(() => {
    if (player.playing || !dragOffset.current) return;
    // A reader taking over drops the note where the runner stopped.
    const offset = dragOffset.current;
    clearDrag();
    dropNote({ dx: Math.round(offset.dx), dy: Math.round(offset.dy) });
  });

  const targets: PartTarget[] = [];
  if (boxes.line) {
    targets.push({
      id: 'line',
      name: annotateTargetName.highlight(ANNOTATE_SERIES),
      box: boxes.line,
      onPress: () => highlight(ANNOTATE_SERIES),
    });
  }
  if (boxes.point && !note) {
    targets.push({
      id: 'point',
      name: annotateTargetName.point(ANNOTATE_SERIES),
      box: boxes.point,
      onPress: addNote,
      pressable: true,
    });
  }
  if (boxes.note && note) {
    targets.push({
      id: 'note',
      name: annotateTargetName.note,
      box: boxes.note,
      onPress: () => {
        if (!player.playing) {
          prepareDrag();
          if (!dragOrigin.current) {
            dropNote(NOTE_DROP);
            return;
          }
        }
        void player.perform(NOTE_MOVE_STEP);
      },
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
          onHighlight={highlight}
          onDraft={(text) => annotate.draft('note', text)}
          onCommit={(text) => {
            annotate.draft('note', text);
            annotate.commit('note');
          }}
        />
      }
      undoLabel={annotate.undoLabel}
      onUndo={annotate.undo}
      player={player}
    >
      {children}
    </DemoDesk>
  );
}
