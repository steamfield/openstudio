/**
 * The annotate section's island: the revenue chart, mounted in edit mode,
 * beside the Annotate fields. Clicking a line highlights its company; a click
 * on Amazon's 2024 point adds a note there; the note's Text field rewrites it; and the
 * note can be dragged on the chart, each drop recorded as the editor records
 * one (`canvas.edit`, "Move the note …"). The demo pointer plays
 * ANNOTATE_SCRIPT once, ending with a drag of the note to open space.
 *
 * Server render, without JavaScript, under reduced motion and on a coarse
 * pointer before Play: the script's end state, with the build-time SVG
 * (children) standing in for the chart until the live one draws.
 */
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  ANNOTATE_CHART_SIZES,
  ANNOTATE_SAMPLE,
  ANNOTATE_SCRIPT,
  ANNOTATE_SERIES,
  annotateCopy,
  annotateTargetName,
} from '../../../landing/annotate';
import { sampleProject, specFor } from '../../../lib/studio-demo';
import { highlightOf, seriesOf } from '../../shared/chart-series';
import { undoLabel } from '../../shared/demo-history';
import {
  COARSE_POINTER_QUERY,
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { chartHeightStyle } from '../../shared/demo-stills';
import { type PartTarget, PartTargets } from '../../shared/part-targets';
import { StillNote } from '../../shared/StillNote';
import { UndoButton } from '../../shared/UndoButton';
import { useHydrated } from '../../shared/use-hydrated';
import { useLiveChart } from '../../shared/use-live-chart';
import { useMediaQuery } from '../../shared/use-media-query';
import { useMotionTools } from '../../shared/use-motion-tools';
import { AnnotateFields } from './AnnotateFields';
import { noteOf } from './annotate-states';
import { type AnnotateBoxes, measureAnnotateTargets, pointTargetSize } from './annotate-targets';
import { useAnnotateState } from './use-annotate-state';
import { useNoteDrag } from './use-note-drag';
import '../../shared/demo-still.css';
import '../../shared/demo-desk.css';

/** The companies, in the sample's order. */
const SERIES = seriesOf(sampleProject(ANNOTATE_SAMPLE));

/** The island. `children` is the build-time stills of the end state (`demoStills`). */
export function AnnotateDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const pointSize = pointTargetSize(useMediaQuery(COARSE_POINTER_QUERY, false));
  const tools = useMotionTools('the annotate demo');
  const annotate = useAnnotateState();
  const { history, draft, refusal } = annotate.state;
  const note = noteOf(history.project);
  const spec = useMemo(() => specFor(history.project), [history.project]);
  const latestProject = useRef(history.project);
  latestProject.current = history.project;

  const live = useLiveChart(hostRef, spec, {
    interaction: 'edit',
    label: 'annotate',
    onSelect: (element) => {
      if (element.type === 'series' && element.series !== null) annotate.highlight(element.series);
    },
    onEdit: annotate.canvasEdit,
  });
  const { chart, draws } = live;

  const [boxes, setBoxes] = useState<AnnotateBoxes>({});
  // OpenChart can draw taller than its host (on a phone it adds room for wrapped chrome).
  const [drawnHeight, setDrawnHeight] = useState(0);
  const measure = useCallback(() => {
    const stage = stageRef.current;
    const svg = hostRef.current?.querySelector('svg') ?? null;
    if (!stage) return;
    const noteId = noteOf(latestProject.current)?.id ?? null;
    const layout = chart.current?.layout ?? null;
    setBoxes(measureAnnotateTargets(stage, svg, layout, ANNOTATE_SERIES, noteId, pointSize));
    setDrawnHeight(svg?.getBoundingClientRect().height ?? 0);
  }, [chart, pointSize]);
  useLayoutEffect(() => {
    if (draws > 0) measure();
  }, [draws, measure]);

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
  const player = useDemoPointer(rootRef, ANNOTATE_SCRIPT, handlers, { label: 'annotate' });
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
  const drawn = hydrated && live.state === 'drawn';

  return (
    <div ref={rootRef} className="demo-desk" style={chartHeightStyle(ANNOTATE_CHART_SIZES)}>
      <div
        ref={stageRef}
        className="demo-stage"
        style={drawn && drawnHeight > 0 ? { minHeight: drawnHeight } : undefined}
      >
        {drawn ? null : <div className="demo-fallback">{children}</div>}
        <div ref={hostRef} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
        {drawn ? <PartTargets targets={targets} label="Parts of the chart" /> : null}
        <StillNote failed={live.state === 'failed'} />
      </div>
      <section className="demo-panel" aria-label={annotateCopy.panelLabel}>
        <AnnotateFields
          series={SERIES}
          highlighted={highlightOf(history.project)}
          note={note}
          draft={draft}
          refusal={refusal}
          disabled={!hydrated}
          onHighlight={annotate.toggleHighlight}
          onDraft={annotate.draft}
          onCommit={annotate.commitText}
        />
        <div className="demo-actions">
          <UndoButton
            label={undoLabel(history)}
            disabled={!hydrated || undoLabel(history) === null}
            onUndo={annotate.undo}
          />
          <DemoControl player={player} />
        </div>
      </section>
      <DemoPointer player={player} />
    </div>
  );
}
