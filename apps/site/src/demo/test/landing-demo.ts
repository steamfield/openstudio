/**
 * Shared steps for the landing demos' browser tests: an island found by its
 * region name, browser preferences answered through `matchMedia`, the player's
 * clock held and moved on by hand, and a walk through a script that resolves
 * each target the way the player does, at the moment the script reaches it,
 * and acts on it as a reader would. The stacked islands share the reads of
 * their pinned chart, docked captions and phone still.
 */
import { expect, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { loadMotionTools } from '../../scripts/motion/register';
import { chartSvg } from '../../test/chart-svg';
import { interceptRequests } from '../../test/intercept';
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

/**
 * Waits until a point measured on the drawing is where a press will land. OpenChart ignores
 * presses during its entrance, and its first draw can be wider than the frame: it shows scaled
 * down until OpenChart draws again at the frame's width, which moves every mark.
 */
export async function chartTakesClicks(chart: Locator): Promise<void> {
  await expect
    .poll(() => {
      const svg = chartSvg(chart.element());
      return {
        entering: svg.classList.contains('oc-animate'),
        fits: Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) < 1,
      };
    })
    .toEqual({ entering: false, fits: true });
}

/** The pinned duplicate chart, which sits outside the island's accessibility tree. */
export function pinnedChart(): Locator {
  return page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
}

/** Only the pinned duplicate's drawing, so the full chart can't satisfy an assertion about the pin. */
export function pinnedDrawing(): Locator {
  return pinnedChart().getByRole('img', { name: /^\w[\w ]* chart showing /, includeHidden: true });
}

/** Scrolls the page so `element`'s top sits `top` px below the viewport's, moving no focus. */
export function scrollTopTo(element: Locator, top: number): void {
  window.scrollTo({
    top: window.scrollY + element.element().getBoundingClientRect().top - top,
    behavior: 'instant',
  });
}

/**
 * The bar captions while the script types `text` into the field labelled `field`: the cleared
 * field's label, then one caption per character, skipping those that end in a space (the bar
 * trims them into the caption before).
 */
export function typedCaptions(field: string, text: string): string[] {
  return [
    field,
    ...Array.from(text, (_, index) => `${field} ${text.slice(0, index + 1)}`).filter(
      (caption) => !caption.endsWith(' '),
    ),
  ];
}

/**
 * Records a docked run from now on: every caption the bar shows, and every distinct value of
 * `offset` (the stage's top inside the island) read at each change to the bar. Both stop when the
 * test finishes.
 */
export function recordDockedRun(bar: Locator, offset: () => number) {
  const captions = recordBarCaptions(bar);
  const offsets = new Set([offset()]);
  const observer = new MutationObserver(() => offsets.add(offset()));
  observer.observe(bar.element(), { childList: true, characterData: true, subtree: true });
  onTestFinished(() => {
    captions.stop();
    observer.disconnect();
  });
  return { captions: captions.captions, offsets: () => [...offsets] };
}

/** A drawing's laid-out width and height and its viewBox height. */
function drawingSize(svg: SVGSVGElement) {
  const box = svg.getBoundingClientRect();
  return { width: box.width, height: box.height, intrinsicHeight: svg.viewBox.baseVal.height };
}

/** A drawing's size (`drawingSize`) and the computed sizes of its texts, sorted. */
export function drawingBox(svg: SVGSVGElement) {
  return {
    ...drawingSize(svg),
    type: [...svg.querySelectorAll('text')].map((text) => getComputedStyle(text).fontSize).sort(),
  };
}

/**
 * Checks a live phone chart against the server's phone still across the 40rem breakpoint: at 375
 * by 667 it reads as `still` did (read with `read` before the server markup left the page), grows
 * past the breakpoint at 768, and returns to exactly the phone reading. `live` reads the island's
 * current drawing.
 */
export async function expectPhoneBoxAcross40rem<Reading extends { height: number }>(
  still: Reading,
  live: () => SVGSVGElement,
  read: (svg: SVGSVGElement) => Reading,
): Promise<void> {
  await expect.poll(() => read(live())).toEqual(still);
  await page.viewport(768, 900);
  await expect.poll(() => read(live()).height).toBeGreaterThan(still.height);
  await page.viewport(375, 667);
  await expect.poll(() => read(live())).toEqual(still);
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

/** Holds cursor movement between explicit playback steps, so a reader's gesture cannot race GSAP. */
export async function holdDemoMotion(): Promise<void> {
  const { gsap } = await loadMotionTools();
  const timeline = gsap.globalTimeline;
  const paused = timeline.paused();
  timeline.pause();
  onTestFinished(() => {
    timeline.paused(paused);
  });
}

/** Records every focus move during playback, including a synchronous move and restore. */
export function recordFocusMoves() {
  const moves: string[] = [];
  const focused = () => {
    const target = document.activeElement;
    if (target) moves.push(target.getAttribute('aria-label') ?? target.tagName);
  };
  document.addEventListener('focusin', focused);
  return {
    moves: () => [...moves],
    stop: () => document.removeEventListener('focusin', focused),
  };
}

/** Steps both playback clocks until the duration or observable stopping condition is reached. */
async function stepPlayback(ms: number, stepMs: number, finished: () => boolean): Promise<void> {
  const { gsap } = await import('gsap');
  const timeline = gsap.globalTimeline;
  const paused = timeline.paused();
  timeline.pause();
  try {
    let elapsed = 0;
    while (!finished() && elapsed < ms) {
      const step = Math.min(stepMs, ms - elapsed);
      await vi.advanceTimersByTimeAsync(step);
      timeline.totalTime(timeline.totalTime() + step / 1000);
      await new Promise(paint);
      elapsed += step;
    }
  } finally {
    timeline.paused(paused);
  }
}

/** Advances both playback clocks by a measured duration, preserving intermediate renders. */
export async function advanceDemoClock(
  ms: number,
  { stepMs = 16 }: { stepMs?: number } = {},
): Promise<void> {
  await stepPlayback(ms, stepMs, () => false);
}

/**
 * Advances timers and GSAP together, one paint per step, until `ready` holds. Steps in a loop
 * rather than `expect.poll`, whose 50 ms interval between attempts would cost more real time than
 * the held time it moves on.
 * @throws {Error} `ready` still fails after the held playback budget.
 */
export async function playUntilReady(
  ready: () => boolean,
  { stepMs = 100 }: { stepMs?: number } = {},
): Promise<void> {
  await stepPlayback(playbackBudgetMs, stepMs, ready);
  if (ready()) return;
  throw new Error(
    `Demo playback did not reach the condition within ${playbackBudgetMs} ms of held time (script duration plus settle timeout, or the 60000 ms default).`,
  );
}

/** Advances timers and GSAP together; the deadline counts held time, not poll backoff. */
export async function playUntil(
  locator: Locator,
  { stepMs = 500 }: { stepMs?: number } = {},
): Promise<void> {
  await stepPlayback(playbackBudgetMs, stepMs, () => locator.query() !== null);
  if (locator.query() !== null) return;
  throw new Error(
    `Demo playback did not reach ${locator} within ${playbackBudgetMs} ms of held time (script duration plus settle timeout, or the 60000 ms default).`,
  );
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
  element.scrollIntoView({ block: 'center', behavior: 'instant' });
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
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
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
  let request: string | null = null;
  let url = '';
  const release = async () => {
    if (request === null) return;
    await session.send('Fetch.continueRequest', { requestId: request });
    request = null;
  };
  const session = await interceptRequests(
    [{ urlPattern: '*/packages/mount/src/table.ts*', requestStage: 'Response' }],
    (event) => {
      request = event.requestId;
      url = event.request.url;
    },
    release,
  );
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
