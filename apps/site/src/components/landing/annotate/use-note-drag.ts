/**
 * The annotate island's drag of its note to NOTE_DROP: the preview redraws
 * the chart at each step with the note at the tween's offset (motion off, so
 * each step draws at once), none of it recorded; the drop records one
 * `canvas.edit`. The drag follows the player: it holds while the demo is
 * paused, and a reader who takes over mid-drag drops the note where it is.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { NOTE_DRAG_MS, NOTE_DROP } from '../../../landing/annotate';
import type { NoteOffset } from '../../../lib/studio-annotate';
import {
  demoContext,
  type MountedVisualization,
  runOperation,
  type StudioProject,
  type SupportedSpec,
  specFor,
} from '../../../lib/studio-demo';
import type { MotionTools } from '../../../scripts/motion';
import type { DemoPlayer } from '../../shared/demo-pointer';
import { noteMoveCall, noteOf } from './annotate-states';
import { currentOffset, type NoteDrag, playNoteDrag } from './note-drag';

/** What the drag works on. */
export type NoteDragSetup = {
  chart: RefObject<MountedVisualization | null>;
  host: RefObject<HTMLElement | null>;
  /** GSAP, or null under reduced motion and before it loads. */
  tools: MotionTools | null;
  player: DemoPlayer;
  /** Records the drop. */
  onDrop: (offset: NoteOffset) => void;
};

/** The chart spec with note `id` drawn at `offset`, with motion off so it draws at once. */
function previewSpec(project: StudioProject, id: string, offset: NoteOffset): SupportedSpec {
  const moved = runOperation(project, noteMoveCall(project, id, offset), demoContext('preview'));
  const spec = specFor(moved.ok ? moved.project : project);
  return { ...spec, animation: false } as SupportedSpec;
}

/** Starts, cancels and awaits the drag. */
export function useNoteDrag({ chart, host, tools, player, onDrop }: NoteDragSetup) {
  const drag = useRef<NoteDrag | null>(null);
  const running = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef({ onDrop, status: player.status });
  useLayoutEffect(() => {
    latest.current = { onDrop, status: player.status };
  });

  // An unmounted island leaves no tween drawing into a destroyed chart.
  useEffect(() => () => drag.current?.cancel(), []);

  useEffect(() => {
    const current = drag.current;
    if (!current) return;
    if (player.status === 'paused') current.pause();
    else if (player.status === 'playing') current.resume();
    // The reader took over, or motion went away: the note stays where it is now.
    else current.stop();
  }, [player.status]);

  /** Drags the note in `project` to NOTE_DROP; without GSAP it lands there at once. */
  const start = (project: StudioProject) => {
    const mounted = chart.current;
    const note = noteOf(project);
    if (!mounted || !note || drag.current) return;
    if (!tools) {
      latest.current.onDrop(NOTE_DROP);
      return;
    }
    const drawAt = (offset: NoteOffset) => mounted.update(previewSpec(project, note.id, offset));
    const noteElement = () =>
      host.current?.querySelector(
        `.oc-annotation-text[data-annotation-id="${CSS.escape(note.id)}"]`,
      ) ?? null;
    const from = currentOffset(noteElement, drawAt);
    drawAt(from);
    const current = playNoteDrag(tools, {
      from,
      to: NOTE_DROP,
      durationMs: NOTE_DRAG_MS,
      onOffset: drawAt,
      cursor: player.cursorRef.current,
    });
    drag.current = current;
    if (latest.current.status === 'paused') current.pause();
    running.current = current.done.then((dropped) => {
      if (drag.current === current) drag.current = null;
      if (dropped) latest.current.onDrop(dropped);
    });
  };

  return {
    start,
    /** Ends a drag without recording it: the island is about to show another state. */
    cancel: () => {
      drag.current?.cancel();
      drag.current = null;
    },
    /** Resolves once no drag is running and the last drop is recorded. */
    whenIdle: () => running.current,
  };
}
