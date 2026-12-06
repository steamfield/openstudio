/**
 * Shared steps for the landing demos' browser tests: an island found by its
 * region name, browser preferences answered through `matchMedia`, the player's
 * clock held and moved on by hand, and a walk through a script that resolves
 * each target the way the player does, at the moment the script reaches it,
 * and acts on it as a reader would.
 */
import { gsap } from 'gsap';
import { expect, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { type DemoStep, type DemoTarget, resolveTarget } from '../components/shared/demo-pointer';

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
  await playUntil(island.getByRole('button', { name: 'Replay demo' }), 55);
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

/**
 * Holds the player's clock for the rest of the test: timeouts, and with
 * `frames` also animation frames and `performance`, for a player that paces
 * itself by frame. The clock then moves only when the test advances it, as
 * `playUntil` does.
 */
export function holdClock({ frames = false }: { frames?: boolean } = {}): void {
  const timeouts = ['setTimeout', 'clearTimeout'] as const;
  const frameClock = ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] as const;
  vi.useFakeTimers({ toFake: frames ? [...timeouts, ...frameClock] : [...timeouts] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/**
 * Moves the held clock on in steps until `locator` is on the page. GSAP keeps real time, so its
 * tweens (the arrow's travel) run fast for the wait only: at that speed everywhere, a slow host
 * plays far past the point where a test means to act mid-run. A test that samples the tweens frame
 * by frame passes `gsapSpeed` 1.
 */
export async function playUntil(locator: Locator, stepMs = 500, gsapSpeed = 50): Promise<void> {
  const speed = gsap.globalTimeline.timeScale();
  gsap.globalTimeline.timeScale(gsapSpeed);
  try {
    await expect
      .poll(
        async () => {
          await vi.advanceTimersByTimeAsync(stepMs);
          if (stepMs < 500) await new Promise(requestAnimationFrame);
          return locator.query() !== null;
        },
        stepMs < 500 ? { interval: 0 } : {},
      )
      .toBe(true);
  } finally {
    gsap.globalTimeline.timeScale(speed);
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
    if (step.kind === 'move') {
      elements.push(await resolved(root, step.target));
    } else if (step.kind === 'click') {
      const element = await resolved(root, step.target);
      elements.push(element);
      await press(element);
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
