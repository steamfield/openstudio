/**
 * The drawn pointer's movement, through GSAP. It travels to a point over a
 * control and dips for a press; GSAP moves only the cursor element (its x, y
 * and scale), never the island or its chart. Coordinates are measured against
 * the cursor's containing block, so it tracks its target when the page scrolls.
 *
 * Without a cursor (a coarse pointer playing the beats) `silentCursor` spends
 * the same time on the clock, so the beats keep their pace.
 */
import type { MotionTools } from '../../../scripts/motion';
import { abortError, type PausableClock } from './pausable-clock';

/** Moves the pointer for the player. Every promise rejects with an AbortError when `signal` aborts. */
export type CursorMover = {
  /** Shows the cursor at its resting place in the island, before the first step. */
  appear(): void;
  /** Travels to `element` over `ms`. */
  travelTo(element: HTMLElement, ms: number, signal: AbortSignal): Promise<void>;
  /** Presses down and back up over `ms`. */
  press(ms: number, signal: AbortSignal): Promise<void>;
  /** Holds or continues the current movement. */
  pause(): void;
  resume(): void;
  /** Stops any movement and hides the cursor. */
  hide(): void;
};

/** Where on a control the arrow's tip lands, as a share of its width and height. */
const AIM = { x: 0.55, y: 0.6 };
/** Where the cursor rests before its first move, as a share of the island's width and height. */
const REST = { x: 0.88, y: 0.9 };
/** How far the arrow shrinks at the bottom of a press. */
const PRESSED_SCALE = 0.86;

/** The point `share` of the way across `rect`, relative to the cursor's containing block. */
function pointIn(cursor: HTMLElement, rect: DOMRect, share: { x: number; y: number }) {
  const frame = (cursor.offsetParent ?? cursor.ownerDocument.body) as HTMLElement;
  const origin = frame.getBoundingClientRect();
  return {
    x: rect.left - origin.left - frame.clientLeft + rect.width * share.x,
    y: rect.top - origin.top - frame.clientTop + rect.height * share.y,
  };
}

/** A cursor that GSAP moves around `island`. */
export function gsapCursor(
  cursor: HTMLElement,
  island: HTMLElement,
  { gsap }: MotionTools,
): CursorMover {
  let current: gsap.core.Animation | null = null;

  /** Plays `animation` to its end as a promise; an abort kills it and rejects. */
  const play = (animation: gsap.core.Animation, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        animation.kill();
        return reject(abortError());
      }
      current = animation;
      const abort = () => {
        animation.kill();
        reject(abortError());
      };
      signal.addEventListener('abort', abort, { once: true });
      animation.eventCallback('onComplete', () => {
        signal.removeEventListener('abort', abort);
        current = null;
        resolve();
      });
    });

  return {
    appear() {
      const rest = pointIn(cursor, island.getBoundingClientRect(), REST);
      gsap.set(cursor, { ...rest, scale: 1, autoAlpha: 1 });
    },
    travelTo(element, ms, signal) {
      const to = pointIn(cursor, element.getBoundingClientRect(), AIM);
      return play(gsap.to(cursor, { ...to, duration: ms / 1000, ease: 'power2.inOut' }), signal);
    },
    press(ms, signal) {
      const half = ms / 2000;
      const dip = gsap
        .timeline()
        .to(cursor, { scale: PRESSED_SCALE, duration: half, ease: 'power1.in' })
        .to(cursor, { scale: 1, duration: half, ease: 'power1.out' });
      return play(dip, signal);
    },
    pause() {
      current?.pause();
    },
    resume() {
      current?.resume();
    },
    hide() {
      current?.kill();
      current = null;
      gsap.set(cursor, { autoAlpha: 0 });
    },
  };
}

/** No cursor: each movement takes its time on `clock`, so a beat without a pointer keeps its pace. */
export function silentCursor(clock: PausableClock): CursorMover {
  return {
    appear() {},
    travelTo: (_element, ms, signal) => clock.delay(ms, signal),
    press: (ms, signal) => clock.delay(ms, signal),
    pause() {},
    resume() {},
    hide() {},
  };
}
