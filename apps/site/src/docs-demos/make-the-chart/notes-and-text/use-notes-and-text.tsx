import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { noteMoveCall, noteOf } from '../../../components/landing/annotate/annotate-states';
import { measureAnnotateTargets } from '../../../components/landing/annotate/annotate-targets';
import {
  MEASURE_NOTE_DROP,
  NOTE_DROP_ATTRIBUTES,
} from '../../../components/landing/annotate/note-drop';
import {
  bindField,
  type DemoCheckpoint,
  type DemoScript,
  DemoStill,
  type DemoTiming,
  PartTargets,
  playCalls,
  STILL_WIDTHS,
  StillNote,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMeasuredStage,
  useMediaQuery,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { ANNOTATE_SERIES, NOTE_DROP, NOTE_MOVE_STEP } from '../../../landing/annotate';
import { canvasEditCall, type NoteOffset } from '../../../lib/studio-annotate';
import {
  demoContext,
  runOperation,
  type StudioProject,
  specFor,
  staticSvg,
} from '../../../lib/studio-demo';
import { ADD_NOTE, END_CALLS, END_UI, NOTES_ID, NOTES_SCRIPT } from './notes-and-text';
import { NotesPanel } from './notes-and-text-panels';
import { fieldCall, fieldValue, start, stillAlt } from './notes-and-text-project';
import { type NotesUi, START_UI, uiFromCheckpoint } from './notes-and-text-ui';

export type NotesOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext('notes-and-text', () => 1000);
const end = () => playCalls(start(), END_CALLS, context());
const END = { calls: END_CALLS, ui: END_UI };
export function useNotesAndText({
  label = NOTES_ID,
  autoplay = false,
  timing,
  script = NOTES_SCRIPT,
}: NotesOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^\w-]/g, '');
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [ui, setUi] = useState<NotesUi>(uiFromCheckpoint(END_UI));
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const note = noteOf(project.project);
  const latest = useRef(project.project);
  latest.current = project.project;
  const spec = useMemo(
    () => ({
      ...specFor(project.project, { chromeLayout: 'subtract' }),
      animation: false as const,
    }),
    [project.project],
  );
  const live = useLiveChart(host, spec, {
    interaction: 'edit',
    label: 'notes and text',
    waitForEntrance: false,
    onEdit: (transaction) =>
      project.apply((p) => canvasEditCall(p, transaction, () => 'revenue-note')),
  });
  const readTargets = useCallback(
    (stage: HTMLElement, svg: SVGSVGElement | null) =>
      measureAnnotateTargets(
        stage,
        svg,
        live.chart.current?.layout ?? null,
        ANNOTATE_SERIES,
        note?.id ?? null,
        28,
      ),
    [live.chart, note?.id],
  );
  const { stageRef, boxes, measure } = useMeasuredStage(host, live.draws, readTargets, {});
  const origin = useRef<{
    project: StudioProject;
    id: string;
    from: NoteOffset;
    scale: number;
  } | null>(null);
  const prepareDrag = () => {
    const mounted = live.chart.current;
    const element = host.current;
    const p = latest.current;
    const n = noteOf(p);
    if (!mounted || !element || !n) return;
    origin.current = null;
    element.removeAttribute(NOTE_DROP_ATTRIBUTES.x);
    element.removeAttribute(NOTE_DROP_ATTRIBUTES.y);
    let restore = false;
    try {
      const label = () =>
        element.querySelector(
          `.oc-annotation-text[data-annotation-id="${CSS.escape(n.id)}"] .oc-annotation-label`,
        );
      const before = label()?.getBoundingClientRect();
      if (!before) return;
      const destination = runOperation(p, noteMoveCall(p, n.id, NOTE_DROP), context());
      if (!destination.ok) throw new Error(destination.message);
      mounted.update({
        ...specFor(destination.project, { chromeLayout: 'subtract' }),
        animation: false,
      });
      restore = true;
      const after = label()?.getBoundingClientRect();
      const svg = element.querySelector('svg');
      const scale = svg?.viewBox.baseVal.width
        ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width
        : 1;
      if (!after || !Number.isFinite(scale) || scale <= 0) return;
      const by = { x: after.left - before.left, y: after.top - before.top };
      origin.current = {
        project: p,
        id: n.id,
        from: { dx: NOTE_DROP.dx - by.x / scale, dy: NOTE_DROP.dy - by.y / scale },
        scale,
      };
      element.setAttribute(NOTE_DROP_ATTRIBUTES.x, String(by.x));
      element.setAttribute(NOTE_DROP_ATTRIBUTES.y, String(by.y));
    } finally {
      if (restore) mounted.update(spec);
    }
  };
  // The shared landing step asks its target's host to measure the actual destination.
  const measureListener = useRef(prepareDrag);
  measureListener.current = prepareDrag;
  const hostWithMeasure = useCallback((element: HTMLDivElement | null) => {
    host.current = element;
    if (!element) return;
    const listener = () => measureListener.current();
    element.addEventListener(MEASURE_NOTE_DROP, listener);
    return () => element.removeEventListener(MEASURE_NOTE_DROP, listener);
  }, []);
  const restore = async (checkpoint: DemoCheckpoint) => {
    origin.current = null;
    await project.applyCheckpoint(checkpoint);
    flushSync(() => setUi(uiFromCheckpoint(checkpoint.ui)));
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
        origin.current = null;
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
      drag: ({ x, y, complete }) => {
        const from = origin.current;
        if (!from) return;
        const offset = { dx: from.from.dx + x / from.scale, dy: from.from.dy + y / from.scale };
        const call = noteMoveCall(from.project, from.id, offset);
        const preview = runOperation(from.project, call, context());
        if (!preview.ok) throw new Error(`W10 could not preview the note drag: ${preview.message}`);
        live.chart.current?.update({
          ...specFor(preview.project, { chromeLayout: 'subtract' }),
          animation: false,
        });
        if (complete) {
          project.apply((p) =>
            noteMoveCall(p, from.id, { dx: Math.round(offset.dx), dy: Math.round(offset.dy) }),
          );
          origin.current = null;
        }
      },
    },
    { id: NOTES_ID, label, autoplay, timing },
  );
  const add = () => {
    if (ui.tool !== 'text' || noteOf(latest.current)) return;
    project.apply(ADD_NOTE);
    setUi(START_UI);
  };
  const phone =
    'annotations' in project.project.spec
      ? project.project.spec.annotations?.find((n) => n.type === 'text')?.responsive
      : undefined;
  const field = (key: string, label: string) => ({
    field: key,
    label,
    value: fieldValue(project.project, key) ?? '',
    draft: project.draftValue?.key === key ? project.draftValue.text : null,
    disabled: !hydrated,
    onDraft: (text: string) => project.draft(key, text),
    onCommit: () => project.commit(key),
  });
  const panel = (
    <div>
      <NotesPanel
        ui={ui}
        field={field}
        undo={project.undoLabel}
        onUndo={project.undo}
        onTool={(tool) => setUi({ tool })}
        phone={note ? (phone === false ? 'show' : phone === 'hide' ? 'hide' : 'notes') : null}
        onPhone={(phone) => {
          if (note)
            project.apply({
              name: 'annotation.update',
              input: { ref: `annotation:${note.id}`, changes: { phone } },
            });
        }}
      />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </div>
  );
  const still = useMemo(
    () => (
      <div role="img" aria-label={stillAlt(project.project)}>
        {(['narrow', 'wide'] as const).map((size) => (
          <div
            key={size}
            data-still={size}
            dangerouslySetInnerHTML={{
              __html: staticSvg(project.project, {
                width: STILL_WIDTHS[size],
                height: 400,
                chromeLayout: 'subtract',
                idPrefix: `notes-${id}-${size}`,
              }),
            }}
          />
        ))}
      </div>
    ),
    [project.project, id],
  );
  const drawn = hydrated && live.state === 'drawn';
  const targets = [];
  if (boxes.point && !note && ui.tool === 'text')
    targets.push({
      id: 'point',
      name: 'Add a note at Amazon’s 2024 value',
      box: boxes.point,
      onPress: add,
      pressable: true,
    });
  if (boxes.note && note)
    targets.push({
      id: 'note',
      name: 'Move the note to open space',
      box: boxes.note,
      onPress: () => {
        void player.perform(NOTE_MOVE_STEP);
      },
    });
  const chart = (
    <div ref={stageRef} className="demo-stage">
      <div className="h-100">
        {!drawn || !motion ? <DemoStill>{still}</DemoStill> : null}
        <div className="demo-chart-slot absolute inset-0" data-drawn={drawn ? '' : undefined}>
          <div
            ref={hostWithMeasure}
            className="demo-chart demo-live h-100"
            data-drawn={drawn ? '' : undefined}
          />
        </div>
        <PartTargets targets={targets} label="Chart notes" />
      </div>
      <StillNote failed={live.state === 'failed'} />
    </div>
  );
  return {
    rootRef,
    player,
    panel,
    chart,
    chartFailed: live.state === 'failed',
    showEnd,
    showStart: (index: number) => restore(NOTES_SCRIPT[index].checkpoint),
    showResult: (index: number) => restore(chapterResult(NOTES_SCRIPT, END, index)),
  };
}
