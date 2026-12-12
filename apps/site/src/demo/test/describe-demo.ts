/**
 * Shared browser contract. Landing renderers need only their existing product props.
 * Coarse pointers use the same travelling arrow; autoplay false still waits for Play.
 */
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { initAnalytics } from '../../lib/analytics';
import { fakeSdk } from '../../lib/analytics.test-support';
import {
  COARSE_POINTER_QUERY,
  compileScript,
  type DemoEntry,
  type DemoScript,
  type DemoStep,
  type DemoTarget,
  type DemoTiming,
  describeTarget,
  resolveTarget,
} from '..';
import {
  advanceDemoClock,
  browserMatches,
  holdClock,
  holdDemoMotion,
  playUntil,
  playUntilReady,
  preferReducedMotion,
  recordFocusMoves,
  walkScript,
} from './landing-demo';
import { FAST_TIMING } from './timing';

export type DemoView<State> = {
  root: Locator;
  /** Entire DOM-derived project values, Undo label, fields and UI, excluding playback status. */
  read: () => State;
  reset: () => Promise<void>;
  edit: () => Promise<void>;
  unmount: () => Promise<void>;
};
export type DemoRenderOptions = {
  autoplay?: boolean;
  label?: string;
  timing?: DemoTiming;
  script?: DemoScript;
};
export type LandingHarness<State> = {
  script: readonly DemoStep[];
  /** Only when the real script starts and ends in the same visible state. */
  roundTrip?: boolean;
  render: () => Promise<DemoView<State>>;
  server: () => State;
  edited: (before: State) => State;
  act?: (step: DemoStep, root: Locator) => Promise<boolean>;
};
export type ChapterView<State> = DemoView<State> & {
  seek: (index: number) => Promise<void>;
  rebuild: () => Promise<void>;
};
export type ChapterHarness<State> = Omit<LandingHarness<State>, 'render' | 'script'> & {
  script: DemoScript;
  render: (options?: DemoRenderOptions) => Promise<ChapterView<State>>;
  captions: (view: DemoView<State>) => readonly string[];
};
export type DemoHarness<State> = LandingHarness<State> | ChapterHarness<State>;
/** A walkthrough's project and live chart, with geometry, once a script prefix has played to Replay. */
type PlayedChapter<State> = { played: State; chart: ReturnType<typeof readChart> };

function htmlRoot<State>(view: DemoView<State>): HTMLElement {
  const root = view.root.element();
  if (!(root instanceof HTMLElement)) throw new TypeError('A demo root must be HTML.');
  return root;
}
function focus(element: Element) {
  if (!(element instanceof HTMLElement)) throw new TypeError('Expected an HTML control.');
  element.focus();
}
export function readerControl(
  view: { root: Locator },
  pointer: boolean,
  proxies: readonly DemoTarget[] = [],
): Element {
  const controls = ['textbox', 'button', 'radio', 'slider', 'checkbox', 'link'].flatMap((role) =>
    view.root.getByRole(role).elements(),
  );
  const control = controls.find(
    (element) =>
      element instanceof HTMLElement &&
      !element.closest('[data-demo-control]') &&
      !element.hasAttribute('disabled') &&
      (!pointer ||
        getComputedStyle(element).pointerEvents !== 'none' ||
        (!element.closest('.part-target') &&
          !proxies.some((target) =>
            view.root
              .getByRole(target.role, { name: target.name, exact: true })
              .elements()
              .includes(element),
          ))),
  );
  if (!control) throw new Error('The demo needs a live reader control for takeover.');
  return control;
}

/** The element a reader's role query finds for `target`, scoped as the target is. */
function readerQuery(root: Locator, target: DemoTarget): Locator {
  const scope = target.within ? readerQuery(root, target.within) : root;
  return scope.getByRole(target.role as Parameters<Locator['getByRole']>[0], {
    name: target.name,
    exact: true,
  });
}

let demoSdk: ReturnType<typeof fakeSdk> | undefined;
/**
 * The page's analytics on a fake SDK, started once per test file (analytics starts once per page),
 * with the calls recorded so far cleared. Every demo test in a file that reads captures uses it,
 * so the order the tests run in can't leave one of them reading an SDK that never loaded.
 */
export async function recordDemoAnalytics(): Promise<ReturnType<typeof fakeSdk>> {
  if (!demoSdk) {
    const sdk = fakeSdk();
    await initAnalytics({ key: 'phc_demo_contract', site: 'openstudio' }, sdk.load);
    sdk.fireLoaded();
    demoSdk = sdk;
  }
  demoSdk.calls.length = 0;
  return demoSdk;
}

/** The `demo_interacted` captures for one demo id, as the SDK received them. */
export function capturesFor(sdk: ReturnType<typeof fakeSdk>, id: string): unknown[][] {
  return sdk.calls.filter(
    (call) =>
      call[1] === 'demo_interacted' &&
      typeof call[2] === 'object' &&
      call[2] !== null &&
      'demo' in call[2] &&
      call[2].demo === id,
  );
}

/** Case 1's real reader walk, also used by the fixture's negative harness probes. */
export async function walkDemoAsReader<State>(
  entry: DemoEntry,
  harness: DemoHarness<State>,
  view: DemoView<State>,
): Promise<void> {
  await view.reset();
  const server = harness.server();
  if (!harness.roundTrip)
    expect(view.read(), 'Reset must leave the server end state.').not.toEqual(server);
  const walked: State[] = [view.read()];
  for (const { step } of compileScript(harness.script, FAST_TIMING).steps) {
    if ('target' in step) {
      await expect
        .poll(() => resolveTarget(htmlRoot(view), step.target))
        .toBeInstanceOf(HTMLElement);
      expect(
        resolveTarget(htmlRoot(view), step.target),
        `The ${describeTarget(step.target)} target must be the control a reader's query finds`,
      ).toBe(readerQuery(view.root, step.target).element());
    }
    if (!(await harness.act?.(step, view.root))) {
      if (
        step.kind === 'paste' ||
        step.kind === 'dropFile' ||
        step.kind === 'drag' ||
        step.kind === 'hover' ||
        step.kind === 'scrollWithin'
      )
        throw new Error(`The ${entry.id} harness must provide the reader's ${step.kind} gesture.`);
      await walkScript(htmlRoot(view), [step]);
    }
    walked.push(view.read());
  }
  expect(walked, 'Reader actions must leave the server end state during the walk.').not.toEqual(
    walked.map(() => server),
  );
  expect(view.read(), 'Reader actions must reach the server end state.').toEqual(server);
}

/**
 * A paint attribute without the number OpenChart's page-wide id counter gives a pattern or
 * gradient ("url(#oc-pattern-81)"), which differs between two mounts of the same chart.
 */
function paint(node: Element, attribute: string): string | null {
  return node.getAttribute(attribute)?.replace(/^url\(#([\w-]+?)-\d+\)$/, 'url(#$1)') ?? null;
}

/**
 * Rendered text, data and mark colors; chapter comparisons also include SVG geometry. Exported so
 * a demo's own test can check that a real change still reads as one through `paint`.
 */
export function readChart<State>(view: DemoView<State>, geometry = false) {
  const chart = view.root.getByRole('region', { name: 'Chart', exact: true }).element();
  return [...chart.querySelectorAll('svg text, svg path, svg rect, table, [role="table"]')].map(
    (node) => ({
      text: node.textContent,
      shape: node.tagName,
      fill: paint(node, 'fill'),
      opacity: node.getAttribute('opacity'),
      stroke: paint(node, 'stroke'),
      ...(geometry && {
        geometry: Object.fromEntries(
          ['d', 'x', 'y', 'width', 'height', 'transform'].map((attribute) => [
            attribute,
            node.getAttribute(attribute),
          ]),
        ),
      }),
    }),
  );
}

export function describeDemo<State>(entry: DemoEntry, harness: DemoHarness<State>): void {
  const guided = 'captions' in harness ? harness : null;
  const timeline = compileScript(harness.script, FAST_TIMING);
  const chapters = timeline.chapters;
  // Every step kind slow, so a reader action lands before the script reaches it even while a
  // waiting command moves the held clock on in real time on a slow host.
  const slow = { ...FAST_TIMING, moveMs: 5_000, pressMs: 1_000, perCharacterMs: 200 };
  const mount = (options?: DemoRenderOptions) =>
    entry.kind === 'landing'
      ? harness.render()
      : guided
        ? guided.render({ autoplay: false, label: entry.id, timing: FAST_TIMING, ...options })
        : Promise.reject(new TypeError('A walkthrough needs a chapter harness.'));
  const control = (view: DemoView<State>, name: string) =>
    view.root.getByRole('button', { name: `${name} demo`, exact: true });
  const pointer = (view: DemoView<State>) =>
    view.root.getByRole('img', { name: 'Demo pointer', includeHidden: true });
  const press = async (view: DemoView<State>, name: string) => {
    await expect.element(control(view, name)).toBeVisible();
    focus(control(view, name).element());
    await userEvent.keyboard('{Enter}');
  };
  const finish = async (view: DemoView<State>) => {
    if (entry.kind === 'landing') await expect.element(control(view, 'Pause')).toBeVisible();
    else await press(view, 'Play');
    // Give initial chart draws paint boundaries within the held-time budget.
    await playUntil(control(view, 'Replay'));
  };
  const advancePastScript = (timing = FAST_TIMING) =>
    advanceDemoClock(
      compileScript(harness.script, entry.kind === 'landing' ? {} : timing).durationMs + 1000,
      { stepMs: 1000 },
    );

  describe(`${entry.id} demo contract`, () => {
    it('case 1: every target resolves at its step and reader actions reach the end', async () => {
      preferReducedMotion();
      const view = await mount();
      await walkDemoAsReader(entry, harness, view);
    });
    it('case 2: full play and Replay match the server project, Undo and fields', async () => {
      holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
      const view = await mount();
      let endChart: ReturnType<typeof readChart> | undefined;
      if (guided) {
        await expect.element(control(view, 'Play')).toBeVisible();
        await expect.poll(() => readChart(view).length).toBeGreaterThan(0);
        endChart = readChart(view);
        expect([...htmlRoot(view).querySelectorAll('img')]).toEqual([]);
        // Case 3's last chapter already plays the whole script from Play, so one full play is
        // enough here: a reader takes over and edits, and Replay must still reach the end state.
        await press(view, 'Play');
        // Pause first: the playing script can remove a focused control before the reader's key
        // lands, sending the key outside the island, and a paused script moves nothing.
        await press(view, 'Pause');
        focus(readerControl(view, false));
        await userEvent.keyboard('{Shift}');
        await expect.element(control(view, 'Replay')).toBeVisible();
        const edited = harness.edited(view.read());
        await view.edit();
        await expect.poll(view.read).toEqual(edited);
      } else {
        await finish(view);
        expect(view.read()).toEqual(harness.server());
      }
      await press(view, 'Replay');
      // Replay must actually start another run before its final state can count as success.
      expect(control(view, 'Pause').query()).not.toBeNull();
      await playUntil(control(view, 'Replay'));
      expect(view.read()).toEqual(harness.server());
      if (endChart) expect(readChart(view)).toEqual(endChart);
    });
    /**
     * Played chapter ends for this walkthrough, keyed by chapter index. Filled lazily by
     * `playedThrough`, so a case run alone plays its own prefix and a later case reuses it.
     */
    const playedChapters = new Map<number, PlayedChapter<State>>();
    /**
     * The project and live chart (with geometry) after playing the script through chapter
     * `index` on a held clock, read from an island of its own that is gone again on return.
     * Holds the clock either way, so the case that asks runs on a held clock whether or not the
     * prefix was already played. Only a prefix played to Replay is cached: a reading taken
     * mid-play can catch geometry mid-transition.
     */
    const playedThrough = async (chartHarness: ChapterHarness<State>, index: number) => {
      holdClock({ script: harness.script, timing: FAST_TIMING });
      const cached = playedChapters.get(index);
      if (cached) return cached;
      const prefix = await chartHarness.render({
        autoplay: false,
        label: `${entry.id} prefix`,
        timing: FAST_TIMING,
        script: harness.script.slice(0, index + 1),
      });
      await finish(prefix);
      const chapterEnd = { played: prefix.read(), chart: readChart(prefix, true) };
      await prefix.unmount();
      playedChapters.set(index, chapterEnd);
      return chapterEnd;
    };
    // Each chapter's seeks get two cases, with motion and under reduced motion, sharing one played
    // prefix through the cache above: a walkthrough whose every redraw is costly (a map) would
    // otherwise spend one case's whole budget on three islands and nine landings under a loaded
    // CI runner.
    if (guided)
      for (const [index] of chapters.entries()) {
        it(`case 3: seek(${index}) from each neighbor shows the same live chart and project as playing through that chapter`, async () => {
          const { played, chart } = await playedThrough(guided, index);
          const view = await guided.render({ autoplay: false, timing: FAST_TIMING });
          for (const neighbor of [index - 1, index + 1].filter(
            (i) => i >= 0 && i < chapters.length,
          )) {
            await view.seek(neighbor);
            await view.seek(index);
            await expect.poll(view.read).toEqual(played);
            await expect.poll(() => readChart(view, true)).toEqual(chart);
            await expect.element(control(view, 'Play')).toBeVisible();
          }
        });
        it(`case 3: seek(${index}) under reduced motion, by its chapter button and by Next and Back, shows the same live chart and project as playing through that chapter`, async () => {
          const { played, chart } = await playedThrough(guided, index);
          // Reduced motion has no Play: its chapter button, and Next and Back from the neighbors,
          // must land on the same played result.
          preferReducedMotion();
          const still = await mount();
          const caption = (i: number) =>
            still.root.getByRole('button', { name: chapters[i].caption, exact: true });
          const landed = async () => {
            await expect.poll(still.read).toEqual(played);
            await expect.poll(() => readChart(still, true)).toEqual(chart);
          };
          await caption(index).click();
          await landed();
          if (index > 0) {
            await caption(index - 1).click();
            await still.root.getByRole('button', { name: 'Next', exact: true }).click();
            await landed();
          }
          if (index < chapters.length - 1) {
            await caption(index + 1).click();
            await still.root.getByRole('button', { name: 'Back', exact: true }).click();
            await landed();
          }
        });
      }
    it('case 4: reduced motion shows the live end state with no pointer and no Play', async () => {
      let played: State | undefined;
      if (guided) {
        holdClock({ script: harness.script, timing: FAST_TIMING });
        const full = await mount();
        await finish(full);
        played = full.read();
        await full.unmount();
      }
      preferReducedMotion();
      const view = await mount();
      expect(view.read()).toEqual(harness.server());
      expect(pointer(view).query()).toBeNull();
      expect(control(view, 'Play').query()).toBeNull();
      if (guided) {
        await expect.poll(view.read).toEqual(played);
        await expect.poll(() => readChart(view).length).toBeGreaterThan(0);
      }
    });
    it('case 5: a coarse pointer gets the travelling arrow; autoplay false waits for Play', async () => {
      browserMatches(COARSE_POINTER_QUERY, true);
      holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
      const view = await mount();
      await expect
        .element(control(view, entry.kind === 'landing' ? 'Pause' : 'Play'))
        .toBeVisible();
      await expect.element(pointer(view)).toBeInTheDocument();
      if (entry.kind !== 'landing') {
        expect(view.read()).toEqual(harness.server());
        await press(view, 'Play');
      }
      await expect.element(pointer(view)).toBeVisible();
      await playUntil(control(view, 'Replay'), { stepMs: 50 });
      expect(view.read()).toEqual(harness.server());
      await expect.element(pointer(view)).not.toBeVisible();
    });
    for (const takeover of ['key', 'click'])
      it(`case 6: trusted ${takeover} takeover stops the script and reader edits keep real Undo labels`, async () => {
        holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
        await holdDemoMotion();
        const sdk = await recordDemoAnalytics();
        const view = await mount({ timing: slow });
        if (entry.kind === 'landing') await expect.element(control(view, 'Pause')).toBeVisible();
        else await press(view, 'Play');
        await playUntilReady(
          () =>
            pointer(view)
              .query()
              ?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ?? false,
          { stepMs: 50 },
        );
        await expect.element(pointer(view)).toBeVisible();
        const live = readerControl(
          view,
          takeover === 'click',
          timeline.steps.flatMap(({ step }) =>
            'target' in step && step.target.proxy ? [step.target] : [],
          ),
        );
        if (takeover === 'key') {
          focus(live);
          await userEvent.keyboard('{Shift}');
        } else {
          // A blocked fields panel must fail before a click can take over via
          // its ancestor and make the field clickable on a browser retry.
          expect(getComputedStyle(live).pointerEvents).not.toBe('none');
          const label =
            live instanceof HTMLInputElement && ['radio', 'checkbox'].includes(live.type)
              ? live.labels?.[0]
              : null;
          await userEvent.click(label ?? live);
        }
        expect(control(view, 'Replay').query()).not.toBeNull();
        const edited = harness.edited(view.read());
        await view.edit();
        await expect.poll(view.read).toEqual(edited);
        await advancePastScript(slow);
        expect(view.read()).toEqual(edited);
        // A landing reports its autoplay, a walkthrough the reader's Play, then the takeover once.
        expect(capturesFor(sdk, entry.id)).toEqual(
          ['play', 'takeover'].map((action) => [
            'capture',
            'demo_interacted',
            { demo: entry.id, page: location.pathname, action },
          ]),
        );
      });
    it('case 7: play preserves focus, scroll and location and makes no download', async () => {
      holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
      const view = await mount();
      if (entry.kind === 'landing') await press(view, 'Pause');
      await expect.element(control(view, 'Play')).toBeVisible();
      const play = control(view, 'Play').element();
      if (!(play instanceof HTMLElement)) throw new TypeError('Expected an HTML Play control.');
      // Focusing the starting control must not leave a smooth scroll running into playback.
      play.focus({ preventScroll: true });
      // Flush mount and focus scroll notifications before observing playback.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const active = document.activeElement;
      const focusRecord = recordFocusMoves();
      const navigations: string[] = [],
        downloads: string[] = [];
      const scrolls: { x: number; y: number }[] = [];
      const clicked = (event: MouseEvent) => {
        const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
        if (anchor && !event.defaultPrevented) navigations.push(anchor.getAttribute('href') ?? '');
      };
      const scrolled = () => scrolls.push({ x: scrollX, y: scrollY });
      const original = URL.createObjectURL.bind(URL);
      const blobs = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        downloads.push(blob instanceof Blob ? blob.type : 'MediaSource');
        return original(blob);
      });
      document.addEventListener('click', clicked);
      window.addEventListener('scroll', scrolled);
      onTestFinished(() => {
        blobs.mockRestore();
        focusRecord.stop();
        document.removeEventListener('click', clicked);
        window.removeEventListener('scroll', scrolled);
      });
      await userEvent.keyboard('{Enter}');
      const before = { active, x: scrollX, y: scrollY, href: location.href };
      await playUntil(control(view, 'Replay'));
      expect({
        active: document.activeElement,
        x: scrollX,
        y: scrollY,
        href: location.href,
        focusMoves: focusRecord.moves(),
        navigations,
        downloads,
        scrolls,
      }).toEqual({ ...before, focusMoves: [], navigations: [], downloads: [], scrolls: [] });
      expect(view.read()).toEqual(harness.server());
    });
    if (guided && entry.kind !== 'landing')
      it('case 8: manual playback waits, Pause holds, another Play pauses it and rebuilding a playing demo disposes its run', async () => {
        // Both stages must stay in view: stage-held runs intentionally do not contend.
        await page.viewport(1280, 1800);
        onTestFinished(() => page.viewport(1280, 900));
        holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
        await holdDemoMotion();
        const first = await guided.render({ autoplay: false, label: entry.id, timing: slow });
        await expect.element(control(first, 'Play')).toBeVisible();
        await advancePastScript(slow);
        expect(first.read()).toEqual(harness.server());
        const second = await guided.render({
          autoplay: false,
          label: `${entry.id} second`,
          timing: slow,
        });
        await press(first, 'Play');
        await press(first, 'Pause');
        const paused = first.read();
        await advancePastScript(slow);
        expect(first.read()).toEqual(paused);
        await press(first, 'Play');
        await press(second, 'Play');
        await expect.element(control(first, 'Play')).toBeVisible();
        await press(first, 'Play');
        await expect.element(control(second, 'Play')).toBeVisible();
        await expect.element(control(first, 'Pause')).toBeVisible();
        await first.rebuild();
        await advancePastScript(slow);
        await expect.element(control(first, 'Replay')).toBeVisible();
        expect(first.read()).toEqual(harness.server());
        expect(
          pointer(first)
            .elements()
            .map((element) => element.getAttribute('aria-label')),
        ).toEqual(['Demo pointer']);
      });
    if (entry.kind === 'walkthrough')
      it('case 9: walkthroughs have 5 to 9 short chapter captions', () => {
        expect(
          chapters.length,
          `Chapter count ${chapters.length}: expected 5 to 9`,
        ).toBeGreaterThanOrEqual(5);
        expect(
          chapters.length,
          `Chapter count ${chapters.length}: expected 5 to 9`,
        ).toBeLessThanOrEqual(9);
        for (const { caption } of chapters)
          expect(
            caption.trim().split(/\s+/).length,
            `Caption "${caption}" exceeds 25 words`,
          ).toBeLessThanOrEqual(25);
      });
    if (chapters.length && guided)
      it('case 10: metadata captions and checkpoints equal the script and visible captions', async () => {
        preferReducedMotion();
        const view = await mount();
        expect((await entry.meta()).chapters).toEqual(
          chapters.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
        );
        expect(guided.captions(view)).toEqual(chapters.map(({ caption }) => caption));
      });
  });
}
