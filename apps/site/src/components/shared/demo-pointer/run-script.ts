/**
 * Plays a compiled script once against an island. Each step resolves its
 * target at the moment it runs (the island changes as the script plays), the
 * cursor travels there, and the step acts:
 *
 * - a click dispatches a real, untrusted `click` on the control, so the
 *   island's own handler runs. It never moves focus. On a link, or anything in
 *   a `[data-demo-inert]`, the click is cancelled before it lands, so the
 *   handler runs but no navigation or download follows. While pressed the
 *   control carries `data-demo-pressed`, for its pressed look.
 * - typing hands the island the text typed so far, one character at a time;
 *   the island owns the field's value.
 * - a settle awaits the island's redraw.
 *
 * The run resolves when the last step ends and rejects with an AbortError when
 * `signal` aborts, or with the error a step hit (a missing target, a failed
 * redraw).
 */
import type { CursorMover } from './cursor';
import type { PausableClock } from './pausable-clock';
import { resolveTarget } from './resolve-target';
import type { DemoStep, DemoTimeline, DemoTiming } from './script';

/** One step of typing: the field, the text it holds so far, and whether that is all of it. */
export type DemoTyping = { element: HTMLElement; text: string; complete: boolean };

/** What a run needs from the island. */
export type RunIsland = {
  /** Sets the field to the text typed so far; commits it when `complete`. */
  type?: (typing: DemoTyping) => void;
  /** Resolves once the island's chart has redrawn, such as its mount's `whenDrawn()`. */
  settle?: () => Promise<unknown>;
};

/** Everything a run plays with. */
export type RunContext = {
  root: HTMLElement;
  island: RunIsland;
  cursor: CursorMover;
  clock: PausableClock;
  signal: AbortSignal;
};

/** Marks a control while the script presses it. */
export const PRESSED_ATTRIBUTE = 'data-demo-pressed';
/** Marks a subtree whose scripted clicks run their handler but take no default action. */
export const INERT_SELECTOR = 'a, [data-demo-inert]';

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

/** Plays one step to its end. */
async function playStep(step: DemoStep, timing: DemoTiming, context: RunContext): Promise<void> {
  const { root, island, cursor, clock, signal } = context;
  switch (step.kind) {
    case 'wait':
      return clock.delay(step.ms, signal);
    case 'settle':
      await island.settle?.();
      return;
    case 'move':
      return cursor.travelTo(resolveTarget(root, step.target), timing.moveMs, signal);
    case 'click': {
      const element = resolveTarget(root, step.target);
      await cursor.travelTo(element, timing.moveMs, signal);
      element.setAttribute(PRESSED_ATTRIBUTE, '');
      try {
        await cursor.press(timing.pressMs, signal);
        dispatchClick(element);
      } finally {
        element.removeAttribute(PRESSED_ATTRIBUTE);
      }
      return;
    }
    case 'type': {
      const element = resolveTarget(root, step.target);
      await cursor.travelTo(element, timing.moveMs, signal);
      const characters = [...step.text];
      for (const [index] of characters.entries()) {
        await clock.delay(timing.perCharacterMs, signal);
        const text = characters.slice(0, index + 1).join('');
        island.type?.({ element, text, complete: index === characters.length - 1 });
      }
      return;
    }
  }
}

/** Plays `timeline` from its first step to its last. */
export async function runScript(timeline: DemoTimeline, context: RunContext): Promise<void> {
  const { cursor, clock, signal } = context;
  await clock.whenRunning(signal);
  cursor.appear();
  for (const { step } of timeline.steps) {
    await clock.whenRunning(signal);
    await playStep(step, timeline.timing, context);
    // A settle can't be cancelled; a stop that came during it ends the run here.
    if (signal.aborted) throw signal.reason;
  }
}
