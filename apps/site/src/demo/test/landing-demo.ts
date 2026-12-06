/**
 * Shared steps for the landing demos' browser tests: an island found by its
 * region name, browser preferences answered through `matchMedia`, the player's
 * clock held and moved on by hand, and a walk through a script that resolves
 * each target the way the player does, at the moment the script reaches it,
 * and acts on it as a reader would.
 */
import { expect, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { loadMotionTools } from '../../scripts/motion/register';
import {
  compileScript,
  type DemoOffset,
  type DemoScript,
  type DemoStep,
  type DemoTarget,
  type DemoTiming,
  resolveTarget,
} from '..';

/** The island (or any landmark) the page names `label`, matched exactly. */
export function region(label: string): Locator {
  return page.getByRole('region', { name: label, exact: true });
}

/**
 * Records the bar's rendered caption lines without consecutive duplicates.
 * @throws {Error} The group has no demo control.
 */
export function recordBarCaptions(bar: Locator): { captions(): string[]; stop(): void } {
  const root = bar.element() as HTMLElement;
  const button = bar.getByRole('button').element() as HTMLElement;
  const captions: string[] = [];
  const record = () => {
    const text = root.innerText
      .slice(button.innerText.length)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join(' ');
    if (captions.at(-1) !== text) captions.push(text);
  };
  record();
  const observer = new MutationObserver(record);
  observer.observe(root, { subtree: true, childList: true, characterData: true });
  return { captions: () => [...captions], stop: () => observer.disconnect() };
}

/**
 * Reads the bar's current visible caption and releases its observer.
 * @throws {Error} The group has no demo control.
 */
export function currentCaption(bar: Locator): string | undefined {
  const recorded = recordBarCaptions(bar);
  const caption = recorded.captions()[0];
  recorded.stop();
  return caption;
}

/** Finishes a docked run in steps that preserve each caption and its rendered target. */
export async function finishDockedRun(island: Locator): Promise<void> {
  await playUntil(island.getByRole('button', { name: 'Replay demo' }), { stepMs: 55 });
}

/**
 * Measures the chart image's top inside the island, independent of page scroll.
 * @throws {Error} The island has no unique chart image.
 */
export function stageOffset(island: Locator): number {
  return Math.round(
    island.getByRole('img').element().getBoundingClientRect().top -
      island.element().getBoundingClientRect().top,
  );
}

/** Answers `matchMedia` for `query` as if the browser matched it (or not). */
export function browserMatches(query: string, matches: boolean): void {
  const original = window.matchMedia.bind(window);
  const spy = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((asked) =>
      original(asked === query ? (matches ? 'all' : 'not all') : asked),
    );
  onTestFinished(() => spy.mockRestore());
}

/** Reduced motion: no player, the island keeps its end state and is the reader's. */
export function preferReducedMotion(): void {
  browserMatches('(prefers-reduced-motion: no-preference)', false);
}

// Keep a real paint boundary even when a caller holds animation-frame timers too.
const paint = requestAnimationFrame.bind(window);
let playbackBudgetMs = 60_000;
let heldFrames = false;

/** Restore timers and rebind GSAP to the real animation-frame clock. */
export async function releaseClock(): Promise<void> {
  const frames = heldFrames;
  heldFrames = false;
  playbackBudgetMs = 60_000;
  vi.useRealTimers();
  if (frames) {
    const { gsap } = await loadMotionTools();
    gsap.ticker.sleep();
    gsap.ticker.wake();
  }
}

/**
 * Holds the player's clock until releaseClock or test cleanup: timeouts, and with
 * `frames` also animation frames and `performance`, for a player that paces
 * itself by frame. The clock then moves only when the test advances it, as
 * `playUntil` does.
 */
export function holdClock({
  frames = false,
  script,
  timing,
}: {
  frames?: boolean;
  script?: DemoScript;
  timing?: Partial<DemoTiming>;
} = {}): void {
  const timeline = script && compileScript(script, timing);
  playbackBudgetMs = timeline ? timeline.durationMs + timeline.timing.settleTimeoutMs : 60_000;
  const timeouts = ['setTimeout', 'clearTimeout'] as const;
  const frameClock = ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] as const;
  vi.useFakeTimers({ toFake: frames ? [...timeouts, ...frameClock] : [...timeouts] });
  heldFrames ||= frames;
  onTestFinished(releaseClock);
}

/**
 * Record focusin, permitting only a chart SVG and synchronous restoration to
 * `active`. OpenChart still emits blur/focusout during that pair; this recorder
 * does not suppress those events or promise their absence to other listeners.
 */
export function recordFocusMoves(root: Locator, active: Element | null) {
  const moves: string[] = [];
  const batch: Element[] = [];
  let stopped = false;
  const flush = () => {
    const chartSvgs = root
      .getByRole('img')
      .elements()
      .map((image) => image.closest('svg'));
    for (let index = 0; index < batch.length; index += 1) {
      const element = batch[index];
      if (
        element instanceof SVGElement &&
        root.element().contains(element) &&
        chartSvgs.includes(element.closest('svg')) &&
        batch[index + 1] === active &&
        document.activeElement === active
      ) {
        index += 1;
      } else moves.push(element.getAttribute('aria-label') ?? element.tagName);
    }
    batch.length = 0;
  };
  const focused = () => {
    const target = document.activeElement;
    if (!target) return;
    batch.push(target);
    if (batch.length === 1)
      queueMicrotask(() => {
        if (!stopped) flush();
      });
  };
  document.addEventListener('focusin', focused);
  return {
    moves: () => [...moves],
    stop: () => {
      document.removeEventListener('focusin', focused);
      stopped = true;
    },
  };
}

/** Advances both playback clocks by a measured duration, preserving intermediate renders. */
export async function advanceDemoClock(ms: number): Promise<void> {
  const { gsap } = await import('gsap');
  const timeline = gsap.globalTimeline;
  const paused = timeline.paused();
  timeline.pause();
  try {
    for (let elapsed = 0; elapsed < ms; ) {
      const step = Math.min(16, ms - elapsed);
      await vi.advanceTimersByTimeAsync(step);
      timeline.totalTime(timeline.totalTime() + step / 1000);
      await new Promise(paint);
      elapsed += step;
    }
  } finally {
    timeline.paused(paused);
  }
}

/** Advances timers and GSAP together; the deadline counts held time, not poll backoff. */
export async function playUntil(
  locator: Locator,
  { stepMs = 500 }: { stepMs?: number } = {},
): Promise<void> {
  const { gsap } = await import('gsap');
  const timeline = gsap.globalTimeline;
  const paused = timeline.paused();
  timeline.pause();
  try {
    let elapsed = 0;
    while (locator.query() === null && elapsed < playbackBudgetMs) {
      const step = Math.min(stepMs, playbackBudgetMs - elapsed);
      await vi.advanceTimersByTimeAsync(step);
      timeline.totalTime(timeline.totalTime() + step / 1000);
      await new Promise(paint);
      elapsed += step;
    }
    if (locator.query() !== null) return;
    throw new Error(
      `Demo playback did not reach ${locator} within ${playbackBudgetMs} ms of held time (script duration plus settle timeout, or the 60000 ms default).`,
    );
  } finally {
    timeline.paused(paused);
  }
}

/** The one element in `root` the target names, once it is there. */
async function resolved(root: HTMLElement, target: DemoTarget): Promise<HTMLElement> {
  await expect
    .poll(() => {
      try {
        resolveTarget(root, target);
        return true;
      } catch (error) {
        return String(error);
      }
    })
    .toBe(true);
  return resolveTarget(root, target);
}

/** True when a mouse pointed at the middle of `element` would land on it. */
function underTheMouse(element: HTMLElement): boolean {
  element.scrollIntoView({ block: 'center' });
  const box = element.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return hit !== null && element.contains(hit);
}

/**
 * Presses `element` as a reader would: a click where the mouse reaches it,
 * otherwise focus and Enter, as a keyboard reader presses a part target that
 * lets the mouse through to the chart.
 */
async function press(element: HTMLElement): Promise<void> {
  if (element instanceof HTMLInputElement && ['radio', 'checkbox'].includes(element.type)) {
    const label = element.labels?.[0];
    if (label) {
      await userEvent.click(label);
      return;
    }
  }
  if (underTheMouse(element)) {
    await userEvent.click(element);
    return;
  }
  element.focus();
  await userEvent.keyboard('{Enter}');
}

/**
 * Plays `steps` by hand inside `root`: each target is resolved with the
 * player's own `resolveTarget` when the script reaches it, then pressed, or
 * filled and committed with Enter (a move only resolves). Returns each
 * target's element as it was resolved, in script order.
 */
export async function walkScript(
  root: HTMLElement,
  steps: readonly DemoStep[],
): Promise<HTMLElement[]> {
  const elements: HTMLElement[] = [];
  for (const step of steps) {
    if (step.kind === 'settle') {
      await new Promise(requestAnimationFrame);
      while (root.querySelector('svg.oc-transitioning')) await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    } else if (step.kind === 'move') {
      elements.push(await resolved(root, step.target));
    } else if (step.kind === 'click') {
      const element = await resolved(root, step.target);
      elements.push(element);
      await press(element);
    } else if (step.kind === 'drag') {
      const element = await resolved(root, step.target);
      elements.push(element);
      element.scrollIntoView({ block: 'center' });
      let by: DemoOffset | undefined;
      await expect
        .poll(() => {
          try {
            by = typeof step.by === 'function' ? step.by(element) : step.by;
            return true;
          } catch (error) {
            return String(error);
          }
        })
        .toBe(true);
      if (!by) throw new Error('The reader drag has no measured distance.');
      const box = element.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      // Chart proxies let the mouse through to the renderer's real drag target.
      const hit = document.elementFromPoint(x, y);
      const source = hit && !element.contains(hit) ? hit : element;
      const origin = source.getBoundingClientRect();
      const destination =
        source instanceof SVGElement ? (source.ownerSVGElement ?? source) : source;
      const destinationBox = destination.getBoundingClientRect();
      await userEvent.dragAndDrop(source, destination, {
        sourcePosition: { x: x - origin.left, y: y - origin.top },
        targetPosition: { x: x - destinationBox.left + by.x, y: y - destinationBox.top + by.y },
        steps: 12,
      });
    } else if (step.kind === 'type') {
      const element = await resolved(root, step.target);
      elements.push(element);
      await userEvent.fill(element, step.text);
      await userEvent.keyboard('{Enter}');
    }
  }
  return elements;
}

/**
 * Holds the table renderer's network response until the test releases or fails it.
 * Cleanup releases a pending response and removes the interception and listener.
 * @throws {Error} A browser protocol command fails.
 */
export async function holdRendererChunk() {
  const session = cdp();
  let request: string | null = null;
  let url = '';
  const paused = (event: { requestId: string; request: { url: string } }) => {
    request = event.requestId;
    url = event.request.url;
  };
  const release = async () => {
    if (request === null) return;
    await session.send('Fetch.continueRequest', { requestId: request });
    request = null;
  };
  session.on('Fetch.requestPaused', paused);
  onTestFinished(async () => {
    try {
      await release();
    } finally {
      session.off('Fetch.requestPaused', paused);
      await session.send('Fetch.disable');
      await session.send('Network.setCacheDisabled', { cacheDisabled: false });
    }
  });
  // Test files share one browser, so a file that ran earlier may have cached the chunk; a cached
  // response never reaches the interception.
  await session.send('Network.enable');
  await session.send('Network.setCacheDisabled', { cacheDisabled: true });
  await session.send('Fetch.enable', {
    patterns: [{ urlPattern: '*/packages/mount/src/table.ts*', requestStage: 'Response' }],
  });
  return {
    held: () => request !== null,
    release,
    fail: async () => {
      if (request === null) return;
      await session.send('Fetch.failRequest', { requestId: request, errorReason: 'Failed' });
      request = null;
    },
    url: () => url,
  };
}

/** The live table's body rows, each as its cells' text. */
export function rowsOf(island: Locator): string[][] {
  return island
    .getByRole('row')
    .elements()
    .map((row) =>
      page
        .elementLocator(row)
        .getByRole('gridcell')
        .elements()
        .map((cell) => cell.textContent ?? ''),
    )
    .filter((cells) => cells.length > 0);
}
