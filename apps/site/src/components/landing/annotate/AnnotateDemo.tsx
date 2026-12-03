/**
 * The annotate section's island: the revenue chart, mounted in edit mode,
 * beside the Annotate fields. Clicking a line highlights its company; the
 * point target adds a note there; the note's Text field rewrites it; and the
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
  ANNOTATE_SAMPLE,
  ANNOTATE_SCRIPT,
  ANNOTATE_SERIES,
  annotateCopy,
  annotateTargetName,
} from '../../../landing/annotate';
import { sampleProject, specFor } from '../../../lib/studio-demo';
import {
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  useDemoPointer,
} from '../../shared/demo-pointer';
import { StillNote } from '../../shared/StillNote';
import { useHydrated } from '../../shared/use-hydrated';
import { useMotionTools } from '../../shared/use-motion-tools';
import { undoLabel } from '../refine/demo-history';
import { type PartTarget, PartTargets } from '../refine/part-targets';
import { seriesOf } from '../refine/refine-states';
import { UndoButton } from '../refine/UndoButton';
import { useDemoChart } from '../refine/use-demo-chart';
import { AnnotateFields } from './AnnotateFields';
import { highlightOf, noteOf } from './annotate-states';
import { type AnnotateBoxes, measureAnnotateTargets } from './annotate-targets';
import { useAnnotateState } from './use-annotate-state';
import { useNoteDrag } from './use-note-drag';
import '../refine/demo-desk.css';

/** The companies, in the sample's order. */
const SERIES = seriesOf(sampleProject(ANNOTATE_SAMPLE));

/** The island. `children` is the build-time SVG of the end state. */
export function AnnotateDemo({ children }: { children?: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const tools = useMotionTools('the annotate demo');
  const annotate = useAnnotateState();
  const { history, draft, refusal } = annotate.state;
  const note = noteOf(history.project);
  const spec = useMemo(() => specFor(history.project), [history.project]);
  const latestProject = useRef(history.project);
  latestProject.current = history.project;

  const demoChart = useDemoChart(hostRef, spec, {
    interaction: 'edit',
    label: 'The annotate chart',
    onSelect: (element) => {
      if (element.type === 'series' && element.series !== null) annotate.highlight(element.series);
    },
    onEdit: annotate.canvasEdit,
  });
  const { chart, draws } = demoChart;

  const [boxes, setBoxes] = useState<AnnotateBoxes>({});
  const measure = useCallback(() => {
    const root = rootRef.current;
    const svg = hostRef.current?.querySelector('svg') ?? null;
    if (!root) return;
    const noteId = noteOf(latestProject.current)?.id ?? null;
    const layout = chart.current?.layout ?? null;
    setBoxes(measureAnnotateTargets(root, svg, layout, ANNOTATE_SERIES, noteId));
  }, [chart]);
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
      await demoChart.whenDrawn();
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
      name: annotateTargetName.series(ANNOTATE_SERIES),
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
          <UndoButton label={undoLabel(history)} disabled={!hydrated} onUndo={annotate.undo} />
          <DemoControl player={player} />
        </div>
      </section>
      {live ? <PartTargets targets={targets} label="Parts of the chart" /> : null}
      <DemoPointer player={player} />
    </div>
  );
}
