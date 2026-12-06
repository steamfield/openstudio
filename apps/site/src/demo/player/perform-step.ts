/** One reader-requested step, using the runner without its scripted pointer. */
import { silentCursor } from './cursor';
import { abortError, createPausableClock, isAbort } from './pausable-clock';
import type { RunIsland } from './run-script';
import { type DemoDragging, runScript } from './run-script';
import { compileScript, type DemoStep } from './script';

export type PerformedStep = { done: Promise<void>; cancel: () => void };

/** Cancellation drops a drag at its last delivered frame, before the next reader action. */
export function performStep(
  root: HTMLElement,
  step: DemoStep,
  handlers: () => RunIsland,
  motion: boolean,
  label: string,
): PerformedStep {
  const abort = new AbortController();
  const clock = createPausableClock();
  let dragging: DemoDragging | null = null;
  const commit = () => {
    const last = dragging;
    dragging = null;
    if (last && !last.complete) handlers().drag?.({ ...last, complete: true });
  };
  const instant =
    !motion && (step.kind === 'drag' || step.kind === 'wait') ? { ...step, ms: 0 } : step;
  const timeline = compileScript([instant], {
    moveMs: 0,
    pressMs: 0,
    ...(!motion ? { perCharacterMs: 0 } : {}),
  });
  const done = runScript(timeline, {
    root,
    clock,
    cursor: silentCursor(clock),
    signal: abort.signal,
    caption: () => {},
    island: {
      type: (typing) => handlers().type?.(typing),
      paste: (pasting) => handlers().paste?.(pasting),
      drop: (dropping) => handlers().drop?.(dropping),
      settle: (settling) => handlers().settle?.(settling) ?? Promise.resolve(),
      drag: (frame) => {
        dragging = frame;
        handlers().drag?.(frame);
      },
    },
  }).catch((error: unknown) => {
    if (isAbort(error)) return;
    commit();
    console.error(`The ${label} demo could not perform the reader's step.`, error);
  });
  return {
    done,
    cancel() {
      abort.abort(abortError());
      commit();
    },
  };
}
