/**
 * The pointer's drag of the note, as the OpenChart site's callout demo does
 * it: GSAP tweens a plain `{ dx, dy }` and hands each step to `onOffset`; the
 * island redraws the note at that offset through OpenChart, which draws the
 * connector to match. GSAP never touches the SVG. The drawn cursor, when
 * there is one, moves by the same amount so it keeps hold of the note.
 */

import type { NoteOffset } from '../../../lib/studio-annotate';
import type { MotionTools } from '../../../scripts/motion';

/** A drag in progress. */
export type NoteDrag = {
  /** Resolves with the offset the note was dropped at, at the end or when stopped; null when cancelled. */
  done: Promise<NoteOffset | null>;
  pause(): void;
  resume(): void;
  /** Ends the drag where it is now; `done` resolves with that offset. */
  stop(): void;
  /** Ends the drag without a drop; `done` resolves with null. */
  cancel(): void;
};

/** What a drag needs. */
export type NoteDragOptions = {
  from: NoteOffset;
  to: NoteOffset;
  durationMs: number;
  onOffset: (offset: NoteOffset) => void;
  /** The drawn pointer, moved along with the note; null without one. */
  cursor: HTMLElement | null;
};

/** Plays the drag once with `gsap`. */
export function playNoteDrag({ gsap }: MotionTools, options: NoteDragOptions): NoteDrag {
  const { from, to, durationMs, onOffset, cursor } = options;
  const position = { ...from };
  const grip = cursor
    ? { x: Number(gsap.getProperty(cursor, 'x')), y: Number(gsap.getProperty(cursor, 'y')) }
    : null;
  const { promise, resolve } = Promise.withResolvers<NoteOffset | null>();
  const settle = () => resolve({ dx: Math.round(position.dx), dy: Math.round(position.dy) });
  const tween = gsap.to(position, {
    dx: to.dx,
    dy: to.dy,
    duration: durationMs / 1000,
    ease: 'power2.inOut',
    onUpdate: () => {
      onOffset({ dx: position.dx, dy: position.dy });
      if (cursor && grip) {
        gsap.set(cursor, { x: grip.x + position.dx - from.dx, y: grip.y + position.dy - from.dy });
      }
    },
    onComplete: () => {
      position.dx = to.dx;
      position.dy = to.dy;
      settle();
    },
  });
  return {
    done: promise,
    pause: () => tween.pause(),
    resume: () => tween.resume(),
    stop: () => {
      tween.kill();
      settle();
    },
    cancel: () => {
      tween.kill();
      resolve(null);
    },
  };
}

/**
 * The offset that draws the note where it is now. A new note sits where
 * OpenChart's automatic placement put it, which no offset in the spec
 * records, so this draws it once at offset zero (`drawAt` must draw at once,
 * with motion off) and measures how far it moved.
 */
export function currentOffset(
  noteElement: () => Element | null,
  drawAt: (offset: NoteOffset) => void,
): NoteOffset {
  const before = noteElement()?.getBoundingClientRect();
  drawAt({ dx: 0, dy: 0 });
  const after = noteElement()?.getBoundingClientRect();
  if (!before || !after) return { dx: 0, dy: 0 };
  return { dx: before.left - after.left, dy: before.top - after.top };
}
