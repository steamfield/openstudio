/**
 * Plays a compiled script once against an island. Each step resolves its
 * target at the moment it runs, the cursor travels there, and the step acts.
 * The island re-renders while the pointer moves, so the target is resolved
 * again where it acts: after the travel, before the click lands, and before
 * each typed character. A control gone by then fails with a DemoTargetError
 * naming it.
 *
 * - a click dispatches a real, untrusted `click` on the control, so the
 *   island's own handler runs. It never moves focus. On a link (`a[href]`) the
 *   click is cancelled before it lands, so the handler runs but no navigation
 *   or download follows; any other side effect is the island's to skip while
 *   `playing`. While pressed the control carries `data-demo-pressed`, for its
 *   pressed look.
 * - typing hands the island the text typed so far, one character at a time;
 *   the island owns the field's value.
 * - a drag presses the control and hands the island how far the pointer has
 *   moved since, once a frame (eased in and out), then lets go; the island
 *   moves the control. The control carries `data-demo-pressed` throughout.
 * - a settle awaits the island's redraw, for at most `settleTimeoutMs` of
 *   running time; past that it fails with a DemoSettleError.
 *
 * The run resolves when the last step ends and rejects with an AbortError when
 * `signal` aborts, or with the error a step hit (a missing target, a redraw
 * that failed or never came).
 */
import { captionFor, type DemoCaption } from './caption';
import type { CursorMover } from './cursor';
import type { PausableClock } from './pausable-clock';
import { resolveTarget } from './resolve-target';
import type { DemoStep, DemoTarget, DemoTimeline, DemoTiming } from './script';

/** A settle step whose redraw never resolved within the timing's `settleTimeoutMs`. */
export class DemoSettleError extends Error {
  constructor(
    readonly step: number,
    readonly timeoutMs: number,
  ) {
    super(
      `Step ${step}'s settle waited ${timeoutMs} ms and the island's settle() never resolved. Make it resolve once the chart has redrawn, as a mount's whenDrawn() does.`,
    );
    this.name = 'DemoSettleError';
  }
}

/** One step of typing: the field, the text it holds so far, and whether that is all of it. */
export type DemoTyping = { element: HTMLElement; text: string; complete: boolean };

/** One frame of a drag: the control, how far the pointer has moved from where it pressed, and whether it has let go. */
export type DemoDragging = { element: HTMLElement; x: number; y: number; complete: boolean };

/** What a run needs from the island. */
export type RunIsland = {
  /** Sets the field to the text typed so far; commits it when `complete`. */
  type?: (typing: DemoTyping) => void;
  /** Moves the dragged control to follow the pointer; commits the move when `complete`. */
  drag?: (dragging: DemoDragging) => void;
  /** Resolves once the island's chart has redrawn, such as its mount's `whenDrawn()`. */
  settle?: () => Promise<unknown>;
};

/** Everything a run plays with. */
export type RunContext = {
  root: HTMLElement;
  caption: (caption: DemoCaption) => void;
  island: RunIsland;
  cursor: CursorMover;
  clock: PausableClock;
  signal: AbortSignal;
};

/** Marks a control while the script presses it. */
export const PRESSED_ATTRIBUTE = 'data-demo-pressed';
/** Elements whose scripted clicks run their handler but take no default action: links. */
export const INERT_SELECTOR = 'a[href]';

/** Dispatches a click on `element`, cancelled before its default action where that would leave the page or download. */
function dispatchClick(element: HTMLElement): void {
  const event = new MouseEvent('click', {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
  });
  // A listener on the element itself in the capture phase runs before React's
  // root listener sees the event and before the browser's activation behavior.
  const cancel = (seen: Event) => {
    if (seen === event) seen.preventDefault();
  };
  const inert = element.closest(INERT_SELECTOR) !== null;
  if (inert) element.addEventListener('click', cancel, { capture: true, once: true });
  try {
    element.dispatchEvent(event);
  } finally {
    element.removeEventListener('click', cancel, { capture: true });
  }
}

/**
 * Waits for the island's redraw, the run's abort or the deadline, whichever
 * comes first. The deadline runs on the clock, so a paused demo never times out.
 */
async function settled(step: number, context: RunContext, timeoutMs: number): Promise<void> {
  const { island, clock, signal } = context;
  const local = new AbortController();
  const stopLocal = () => local.abort(signal.reason);
  signal.addEventListener('abort', stopLocal, { once: true });
  const aborted = new Promise<never>((_, reject) => {
    local.signal.addEventListener('abort', () => reject(local.signal.reason), { once: true });
  });
  const deadline = clock.delay(timeoutMs, local.signal).then(() => {
    throw new DemoSettleError(step, timeoutMs);
  });
  try {
    await Promise.race([island.settle?.(), deadline, aborted]);
  } finally {
    signal.removeEventListener('abort', stopLocal);
    // Ends the deadline's timer; race has already handled the rejections this causes.
    local.abort();
  }
}

/** A drag's frame length: 30 a second reads as smooth for a pointer and leaves the island time to redraw. */
const DRAG_FRAME_MS = 1000 / 30;

/** Ease in and out over `t` from 0 to 1, as a hand starts and stops a drag. */
function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/** Travels to `target`, then finds it again: the island may have redrawn it on the way. */
async function reach(target: DemoTarget, timing: DemoTiming, context: RunContext) {
  const { root, cursor, signal } = context;
  await cursor.travelTo(resolveTarget(root, target), timing.moveMs, signal);
  return resolveTarget(root, target);
}

/** Plays `scripted`, step number `step` counting from 1, to its end. */
async function playStep(
  step: number,
  scripted: DemoStep,
  timing: DemoTiming,
  context: RunContext,
): Promise<void> {
  const { root, island, cursor, clock, signal } = context;
  const report = (caption: DemoCaption | null) => {
    if (caption) context.caption(caption);
  };
  switch (scripted.kind) {
    case 'wait':
      return clock.delay(scripted.ms, signal);
    case 'settle':
      return settled(step, context, timing.settleTimeoutMs);
    case 'move':
      await reach(scripted.target, timing, context);
      return;
    case 'click': {
      const pressed = await reach(scripted.target, timing, context);
      report(captionFor(scripted, pressed));
      pressed.setAttribute(PRESSED_ATTRIBUTE, '');
      try {
        await cursor.press(timing.pressMs, signal, pressed);
        dispatchClick(resolveTarget(root, scripted.target));
      } finally {
        pressed.removeAttribute(PRESSED_ATTRIBUTE);
      }
      return;
    }
    case 'drag': {
      const pressed = await reach(scripted.target, timing, context);
      report(captionFor(scripted, pressed));
      pressed.setAttribute(PRESSED_ATTRIBUTE, '');
      try {
        await cursor.pressDown(timing.pressMs / 2, signal, pressed);
        const frames = Math.max(1, Math.round(scripted.ms / DRAG_FRAME_MS));
        for (let frame = 1; frame <= frames; frame += 1) {
          await clock.delay(scripted.ms / frames, signal);
          const share = easeInOut(frame / frames);
          const x = scripted.by.x * share;
          const y = scripted.by.y * share;
          cursor.dragBy(x, y);
          const element = resolveTarget(root, scripted.target);
          island.drag?.({ element, x, y, complete: frame === frames });
        }
        await cursor.release(timing.pressMs / 2, signal);
      } finally {
        pressed.removeAttribute(PRESSED_ATTRIBUTE);
      }
      return;
    }
    case 'type': {
      const arrived = await reach(scripted.target, timing, context);
      report(captionFor(scripted, arrived, ''));
      const characters = [...scripted.text];
      for (const [index] of characters.entries()) {
        await clock.delay(timing.perCharacterMs, signal);
        const element = resolveTarget(root, scripted.target);
        const text = characters.slice(0, index + 1).join('');
        island.type?.({ element, text, complete: index === characters.length - 1 });
        report(captionFor(scripted, element, text));
      }
      return;
    }
  }
}

/**
 * Plays `timeline` from its first step to its last.
 * @throws {DemoTargetError} A step's target is missing or ambiguous.
 * @throws {DemoSettleError} A redraw misses its deadline.
 * @throws {DOMException} The run is aborted.
 * @throws An island handler's error propagates to the controller.
 */
export async function runScript(timeline: DemoTimeline, context: RunContext): Promise<void> {
  const { cursor, clock, signal } = context;
  await clock.whenRunning(signal);
  cursor.appear();
  for (const [index, { step }] of timeline.steps.entries()) {
    await clock.whenRunning(signal);
    await playStep(index + 1, step, timeline.timing, context);
    if (signal.aborted) throw signal.reason;
  }
}
