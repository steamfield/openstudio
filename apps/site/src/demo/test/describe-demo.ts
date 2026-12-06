/** Shared browser contract. Landing renderers need only the props their product already uses. */
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import {
  COARSE_POINTER_QUERY,
  compileScript,
  type DemoEntry,
  type DemoScript,
  type DemoStep,
  type DemoTiming,
  resolveTarget,
} from '..';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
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
  /** Still-derived values and their equivalent from the visible fields. */
  still: { read: (view: DemoView<State>) => unknown; fromState: (state: State) => unknown };
};
export type DemoHarness<State> = LandingHarness<State> | ChapterHarness<State>;

function htmlRoot<State>(view: DemoView<State>): HTMLElement {
  const root = view.root.element();
  if (!(root instanceof HTMLElement)) throw new TypeError('A demo root must be HTML.');
  return root;
}
function focus(element: Element) {
  if (!(element instanceof HTMLElement)) throw new TypeError('Expected an HTML control.');
  element.focus();
}
function readerControl<State>(view: DemoView<State>, pointer: boolean): Element {
  const controls = ['textbox', 'button', 'radio', 'slider', 'checkbox', 'link'].flatMap((role) =>
    view.root.getByRole(role).elements(),
  );
  const control = controls.find(
    (element) =>
      element instanceof HTMLElement &&
      !element.closest('[data-demo-control]') &&
      !element.hasAttribute('disabled') &&
      (!pointer || getComputedStyle(element).pointerEvents !== 'none'),
  );
  if (!control) throw new Error('The demo needs a live reader control for takeover.');
  return control;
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
    if ('target' in step)
      await expect
        .poll(() => resolveTarget(htmlRoot(view), step.target))
        .toBeInstanceOf(HTMLElement);
    if (!(await harness.act?.(step, view.root))) {
      if (step.kind === 'paste' || step.kind === 'dropFile' || step.kind === 'drag')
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

export function describeDemo<State>(entry: DemoEntry, harness: DemoHarness<State>): void {
  const guided = 'still' in harness ? harness : null;
  const timeline = compileScript(harness.script, FAST_TIMING);
  const chapters = timeline.chapters;
  const slow = { ...FAST_TIMING, perCharacterMs: 200 };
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
    await playUntil(control(view, 'Replay'));
  };
  const advancePastScript = (timing = FAST_TIMING) =>
    vi.advanceTimersByTimeAsync(
      compileScript(harness.script, entry.kind === 'landing' ? {} : timing).durationMs + 1000,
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
      await finish(view);
      expect(view.read()).toEqual(harness.server());
      await press(view, 'Replay');
      // Replay must actually start another run before its final state can count as success.
      expect(control(view, 'Pause').query()).not.toBeNull();
      await playUntil(control(view, 'Replay'));
      expect(view.read()).toEqual(harness.server());
    });
    if (guided)
      for (const [index] of chapters.entries())
        it(`case 3: seek(${index}) restores the played prefix project and UI`, async () => {
          holdClock({
            script: harness.script,
            timing: entry.kind === 'landing' ? {} : FAST_TIMING,
          });
          const prefix = await guided.render({
            autoplay: false,
            label: `${entry.id} prefix`,
            timing: FAST_TIMING,
            script: harness.script.slice(0, index),
          });
          if (index) await finish(prefix);
          else await prefix.reset();
          const played = prefix.read();
          await prefix.unmount();
          const view = await guided.render({
            autoplay: false,
            label: entry.id,
            timing: FAST_TIMING,
          });
          // Move from each neighbor before checking the target; no prefix is replayed twice.
          for (const neighbor of [index - 1, index + 1].filter(
            (i) => i >= 0 && i < chapters.length,
          )) {
            await view.seek(neighbor);
            await view.seek(index);
            await expect.poll(view.read).toEqual(played);
            await expect.element(control(view, 'Play')).toBeVisible();
          }
        });
    it('case 4: reduced motion keeps the still aligned with the fields, including Back and Next', async () => {
      preferReducedMotion();
      const view = await mount();
      expect(view.read()).toEqual(harness.server());
      expect(pointer(view).query()).toBeNull();
      expect(control(view, 'Play').query()).toBeNull();
      if (guided && entry.kind === 'walkthrough') {
        const aligned = () =>
          expect(guided.still.read(view)).toEqual(guided.still.fromState(view.read()));
        aligned();
        // First explicitly seek chapter zero: before the first seek, the end still remains.
        await view.root.getByRole('button', { name: chapters[0].caption, exact: true }).click();
        aligned();
        for (let i = 1; i < chapters.length; i++) {
          await view.root.getByRole('button', { name: 'Next', exact: true }).click();
          aligned();
        }
        for (let i = chapters.length - 2; i >= 0; i--) {
          await view.root.getByRole('button', { name: 'Back', exact: true }).click();
          aligned();
        }
      }
    });
    it('case 5: a coarse pointer autoplays with a ring; autoplay false waits for Play', async () => {
      browserMatches(COARSE_POINTER_QUERY, true);
      holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
      const view = await mount();
      await expect
        .element(control(view, entry.kind === 'landing' ? 'Pause' : 'Play'))
        .toBeVisible();
      if (entry.kind !== 'landing') expect(view.read()).toEqual(harness.server());
      expect(pointer(view).query()).toBeNull();
      const ring = view.root.getByRole('img', { name: 'Demo tap ring', includeHidden: true });
      await expect.element(ring).toBeInTheDocument();
      if (entry.kind !== 'landing') await press(view, 'Play');
      await expect
        .poll(
          async () => {
            await vi.advanceTimersByTimeAsync(10);
            const element = ring.element();
            const style = getComputedStyle(element);
            return style.visibility === 'visible' ? Number(style.opacity) : 0;
          },
          { interval: 0 },
        )
        .toBeGreaterThan(0);
      expect(pointer(view).query()).toBeNull();
      await playUntil(control(view, 'Replay'));
      expect(Number(getComputedStyle(ring.element()).opacity)).toBe(0);
      expect(view.read()).toEqual(harness.server());
      expect(pointer(view).query()).toBeNull();
    });
    for (const takeover of ['key', 'click'])
      it(`case 6: trusted ${takeover} takeover stops the script and reader edits keep real Undo labels`, async () => {
        holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
        const view = await mount({ timing: slow });
        if (entry.kind === 'landing') await expect.element(control(view, 'Pause')).toBeVisible();
        else await press(view, 'Play');
        await expect.element(pointer(view)).toBeVisible();
        const live = readerControl(view, takeover === 'click');
        if (takeover === 'key') {
          focus(live);
          await userEvent.keyboard('{Shift}');
        } else {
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
      });
    it('case 7: play preserves focus, scroll and location and makes no download', async () => {
      holdClock({ script: harness.script, timing: entry.kind === 'landing' ? {} : FAST_TIMING });
      const view = await mount();
      if (entry.kind === 'landing') await press(view, 'Pause');
      await expect.element(control(view, 'Play')).toBeVisible();
      focus(control(view, 'Play').element());
      const active = document.activeElement;
      const focusMoves: string[] = [],
        navigations: string[] = [],
        downloads: string[] = [];
      const scrolls: { x: number; y: number }[] = [];
      const batch: Element[] = [];
      const focused = () => {
        const target = document.activeElement;
        if (!target) return;
        batch.push(target);
        if (batch.length !== 1) return;
        queueMicrotask(() => {
          // OpenChart.select focuses its SVG before withoutFocusMove restores
          // the reader's control synchronously. Permit only those exact pairs.
          const chartSvgs = view.root
            .getByRole('img')
            .elements()
            .map((image) => image.closest('svg'));
          for (let index = 0; index < batch.length; index += 1) {
            const element = batch[index];
            if (
              element instanceof SVGElement &&
              chartSvgs.includes(element.closest('svg')) &&
              batch[index + 1] === active &&
              document.activeElement === active
            ) {
              index += 1;
              continue;
            }
            focusMoves.push(element.getAttribute('aria-label') ?? element.tagName);
          }
          batch.length = 0;
        });
      };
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
      document.addEventListener('focusin', focused);
      document.addEventListener('click', clicked);
      window.addEventListener('scroll', scrolled);
      onTestFinished(() => {
        blobs.mockRestore();
        document.removeEventListener('focusin', focused);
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
        focusMoves,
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
