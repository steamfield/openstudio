/**
 * A docs walkthrough as a reader meets it, driven through the fixture
 * walkthrough (three chapters of real `text.set` calls on a real line chart):
 * the experience.md states before Play, playing, paused, seeking, done, taken
 * over, the reduced-motion stepper and a failed draw, plus keyboard order and
 * what the live region reads out.
 */
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { DemoCheckpoint } from '../player/script';
import { type FixtureOptions, WalkthroughFixture } from '../test/fixture/WalkthroughFixture';
import {
  WALKTHROUGH_CAPTIONS,
  WALKTHROUGH_SCRIPT,
  WALKTHROUGH_TITLE,
} from '../test/fixture/walkthrough-fixture';
import { browserMatches, holdClock, playUntil, preferReducedMotion } from '../test/landing-demo';
import { FAST_TIMING } from '../test/timing';
import { CHART_FAILED_TEXT, INERT_HINT } from './WalkthroughIsland';

const SLOW = { ...FAST_TIMING, perCharacterMs: 200 };
const SAMPLE_SUBTITLE = 'Annual revenue, 2019–2024 · $ billions';

afterEach(() => page.viewport(1280, 900));

async function mount(options: FixtureOptions = {}) {
  const label = options.label ?? WALKTHROUGH_TITLE;
  await render(<WalkthroughFixture label={label} timing={FAST_TIMING} {...options} />);
  return page.getByRole('group', { name: `Walkthrough: ${WALKTHROUGH_TITLE}` }).last();
}

const button = (island: Locator, name: string) => island.getByRole('button', { name, exact: true });
const control = (island: Locator, name: string) => button(island, `${name} demo`);

/** What the reader sees of the panel and the step list. */
function read(island: Locator) {
  return {
    title: (island.getByRole('textbox', { name: 'Title' }).element() as HTMLInputElement).value,
    subtitle: (island.getByRole('textbox', { name: 'Subtitle' }).element() as HTMLInputElement)
      .value,
    undo: island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).element().textContent,
    current: island
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .findIndex((step) => step.getAttribute('aria-current') === 'step'),
    count: island.getByText(/^\d of 3$/).element().textContent,
  };
}

/**
 * Holds or fails the next seek that lands on a chapter's start, after its checkpoint and redraw,
 * the way a slow or broken redraw would; every other seek goes through at once.
 */
function seekGate() {
  let next: { calls: number; outcome: () => Promise<void> } | null = null;
  return {
    afterSeek: async (checkpoint: DemoCheckpoint) => {
      const gate = next;
      if (!gate || gate.calls !== checkpoint.calls.length) return;
      next = null;
      await gate.outcome();
    },
    /** Holds the seek to `chapter` (zero-based) until the returned function is called. */
    hold(chapter: number): () => void {
      let open = () => {};
      const held = new Promise<void>((resolve) => (open = resolve));
      next = { calls: chapter, outcome: () => held };
      return () => open();
    },
    /** Makes the seek to `chapter` fail. */
    fail(chapter: number): void {
      next = { calls: chapter, outcome: () => Promise.reject(new Error('The redraw failed.')) };
    },
  };
}

/** Waits for the next frame, by which every promise a just-released seek was holding has run. */
const afterRelease = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const images = (island: Locator) => [...island.element().querySelectorAll('img')];

/** The chart's drawn text naming `title`; the fields hold theirs as values, not text. */
const chartShows = (island: Locator, title: string) =>
  island
    .getByRole('region', { name: 'Chart' })
    .getByText(title, { exact: true })
    .elements()
    .some((node) => node.checkVisibility({ visibilityProperty: true }));

async function press(island: Locator, name: string) {
  await expect.element(control(island, name)).toBeVisible();
  (control(island, name).element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
}

/** Every text the live region shows, in order. */
function recordAnnouncements(island: Locator): () => string[] {
  const region = island.getByRole('status').element();
  const said: string[] = [];
  const observer = new MutationObserver(() => {
    if (region.textContent) said.push(region.textContent);
  });
  observer.observe(region, { childList: true, characterData: true, subtree: true });
  onTestFinished(() => observer.disconnect());
  return () => [...new Set(said)];
}

const END = {
  title: 'Visits peak in July',
  subtitle: 'Monthly visitors, 2025',
  undo: 'Undo: Set the title to “Visits peak in July”',
};

describe('WalkthroughIsland', () => {
  it('before Play shows the live end state, step 1 current and Play, and never starts by itself', async () => {
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: FAST_TIMING });
    const island = await mount();
    await expect.element(control(island, 'Play')).toBeVisible();
    expect(images(island)).toEqual([]);
    await expect
      .element(island.getByRole('region', { name: 'Chart' }).getByText(END.title, { exact: true }))
      .toBeVisible();
    expect(read(island)).toEqual({ ...END, current: 0, count: '1 of 3' });
    expect(
      island.getByRole('link', { name: 'Open in the editor' }).element().getAttribute('href'),
    ).toBe('/app/');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(island, 'Play')).toBeVisible();
    expect(island.getByRole('status').element().textContent).toBe('');
  });

  it('playing follows the steps, announces each chapter and ends done with Replay', async () => {
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: FAST_TIMING });
    const island = await mount();
    await expect.element(control(island, 'Play')).toBeVisible();
    const said = recordAnnouncements(island);
    await press(island, 'Play');
    await expect.element(control(island, 'Pause')).toBeVisible();
    expect(images(island)).toEqual([]);
    await playUntil(control(island, 'Replay'), { stepMs: 50 });
    expect(read(island)).toEqual({ ...END, current: 2, count: '3 of 3' });
    expect(said()).toEqual([
      `Step 2 of 3: ${WALKTHROUGH_CAPTIONS[1]}`,
      `Step 3 of 3: ${WALKTHROUGH_CAPTIONS[2]}`,
    ]);
    const editor = island.getByRole('link', { name: 'Open in the editor' }).element();
    expect(getComputedStyle(editor).fontWeight).toBe('600');
  });

  it('Pause holds where it is until Play', async () => {
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: SLOW });
    await render(<WalkthroughFixture timing={SLOW} />);
    const island = page.getByRole('group', { name: `Walkthrough: ${WALKTHROUGH_TITLE}` });
    await press(island, 'Play');
    await vi.advanceTimersByTimeAsync(300);
    await press(island, 'Pause');
    const held = read(island);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(read(island)).toEqual(held);
    await expect.element(control(island, 'Play')).toBeVisible();
  });

  it('a step seeks to its result at once, announces it and keeps focus and scroll', async () => {
    // Short enough that the step sits half below the fold, where a focus or scrollIntoView would scroll.
    await page.viewport(1280, 400);
    const island = await mount();
    await expect.element(control(island, 'Play')).toBeVisible();
    const said = recordAnnouncements(island);
    const step = button(island, WALKTHROUGH_CAPTIONS[1]);
    const element = step.element() as HTMLElement;
    // Repeated until the chart has drawn and the page is tall enough to scroll there.
    await expect
      .poll(() => {
        scrollTo(0, scrollY + element.getBoundingClientRect().top - innerHeight + 8);
        return Math.round(innerHeight - element.getBoundingClientRect().top);
      })
      .toBe(8);
    element.focus({ preventScroll: true });
    const scroll = { x: scrollX, y: scrollY };
    await userEvent.keyboard('{Enter}');
    await expect
      .poll(() => read(island))
      .toEqual({
        title: 'Park visits peak in July',
        subtitle: 'Monthly visitors, 2025',
        undo: 'Undo: Set the description to “Monthly visitors, 2025”',
        current: 1,
        count: '2 of 3',
      });
    expect(document.activeElement).toBe(element);
    expect({ x: scrollX, y: scrollY }).toEqual(scroll);
    expect(said()).toEqual([`Step 2 of 3: ${WALKTHROUGH_CAPTIONS[1]}`]);
    await button(island, 'Back').click();
    await expect.poll(() => read(island).current).toBe(0);
    expect(read(island)).toMatchObject({
      title: 'Park visits peak in July',
      undo: 'Undo: Set the title to “Park visits peak in July”',
    });
    await expect.element(control(island, 'Play')).toBeVisible();
  });

  it('a motion-enabled seek renders only its result', async () => {
    const timing = { ...FAST_TIMING, moveMs: 5_000 };
    holdClock({ script: WALKTHROUGH_SCRIPT, timing });
    const island = await mount({ timing });
    await expect.element(control(island, 'Play')).toBeVisible();
    await expect.poll(() => chartShows(island, END.title)).toBe(true);
    const chart = island.getByRole('region', { name: 'Chart' }).element();
    let previous = chart.textContent ?? '';
    const seen: string[] = [];
    const record = () => {
      // An observer runs at every DOM update, including the intermediate draw before a seek resolves.
      const title = chart.textContent ?? '';
      if (previous !== title) seen.push(title);
      previous = title;
    };
    const observer = new MutationObserver(record);
    observer.observe(chart, { childList: true, subtree: true, characterData: true });
    onTestFinished(() => observer.disconnect());
    await button(island, WALKTHROUGH_CAPTIONS[0]).click();
    await expect.poll(() => chartShows(island, 'Park visits peak in July')).toBe(true);
    observer.disconnect();
    expect(seen).toEqual([chart.textContent]);
    expect(chartShows(island, 'Park visits peak in July')).toBe(true);
  });

  it('Play after a motion-enabled seek starts that chapter from its start and plays to the end', async () => {
    // A long first move holds the run on the chapter's start long enough to read it.
    const timing = { ...FAST_TIMING, moveMs: 5_000 };
    holdClock({ script: WALKTHROUGH_SCRIPT, timing });
    const island = await mount({ timing });
    await expect.element(control(island, 'Play')).toBeVisible();
    await button(island, WALKTHROUGH_CAPTIONS[0]).click();
    await expect.poll(() => chartShows(island, 'Park visits peak in July')).toBe(true);
    await press(island, 'Play');
    await expect.element(control(island, 'Pause')).toBeVisible();
    await expect.poll(() => read(island).undo).toBe('Nothing to undo yet');
    await playUntil(control(island, 'Replay'));
    expect(read(island)).toEqual({ ...END, current: 2, count: '3 of 3' });
  });

  it('without motion, a result seek that finishes late keeps the later chapter current', async () => {
    preferReducedMotion();
    const gate = seekGate();
    const island = await mount({ afterSeek: gate.afterSeek });
    await expect.element(button(island, 'Next')).toBeVisible();
    const release = gate.hold(1);
    await button(island, WALKTHROUGH_CAPTIONS[0]).click();
    await button(island, WALKTHROUGH_CAPTIONS[1]).click();
    const later = {
      title: 'Park visits peak in July',
      subtitle: 'Monthly visitors, 2025',
      undo: 'Undo: Set the description to “Monthly visitors, 2025”',
      current: 1,
      count: '2 of 3',
    };
    await expect.poll(() => read(island)).toEqual(later);
    release();
    await afterRelease();
    expect(read(island)).toEqual(later);
  });

  it('a phone still reveals the island and steps if showing the end throws', async () => {
    await page.viewport(390, 844);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => errors.mockRestore());
    const island = await mount({ failEnd: true });
    await expect.element(island.getByRole('list', { name: 'Steps' })).toBeVisible();
    expect(errors.mock.calls.map(([message]) => message)).toEqual([
      'The test/walkthrough walkthrough could not show its end state.',
    ]);
  });

  it('a reader press in the frame takes it over: Replay, live controls, inert controls do nothing', async () => {
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: SLOW });
    const island = await mount();
    await press(island, 'Play');
    await vi.advanceTimersByTimeAsync(300);
    await island.getByRole('textbox', { name: 'Subtitle' }).click();
    await expect.element(control(island, 'Replay')).toBeVisible();
    const stopped = read(island);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(read(island)).toEqual(stopped);
    await island.getByRole('textbox', { name: 'Subtitle' }).fill('Reader subtitle');
    await userEvent.keyboard('{Enter}');
    await expect
      .element(island.getByRole('button', { name: /^Undo:/ }))
      .toHaveTextContent('Undo: Set the description to “Reader subtitle”');
    const theme = island.getByRole('button', { name: 'Theme' });
    await expect.element(theme).toHaveAttribute('aria-disabled', 'true');
    await expect.element(theme).toHaveAccessibleDescription(INERT_HINT);
    await theme.hover();
    await expect.element(island.getByRole('tooltip')).toBeVisible();
    const before = read(island);
    // The fixture's Theme sets the title when it runs; InertControl must stop it, by pointer and by key.
    // Forced: Playwright waits for an aria-disabled control to enable, which this never does.
    await theme.click({ force: true });
    (theme.element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    expect(read(island)).toEqual(before);
  });

  it('reduced motion offers no Play or pointer, and Back and Next show each chapter result on the chart and the panel alike', async () => {
    preferReducedMotion();
    const island = await mount();
    await expect.element(button(island, 'Next')).toBeVisible();
    expect(control(island, 'Play').query()).toBeNull();
    expect(
      island.getByRole('img', { name: 'Demo pointer', includeHidden: true }).query(),
    ).toBeNull();
    expect(images(island)).toEqual([]);
    await expect
      .element(island.getByRole('region', { name: 'Chart' }).getByText(END.title, { exact: true }))
      .toBeVisible();
    const shows = (title: string, subtitle: string, current: number) =>
      expect
        .poll(() => ({ images: images(island), chart: chartShows(island, title), ...read(island) }))
        .toMatchObject({ images: [], chart: true, title, subtitle, current });
    await button(island, WALKTHROUGH_CAPTIONS[0]).click();
    await shows('Park visits peak in July', SAMPLE_SUBTITLE, 0);
    await button(island, 'Next').click();
    await shows('Park visits peak in July', 'Monthly visitors, 2025', 1);
    await button(island, 'Back').click();
    await shows('Park visits peak in July', SAMPLE_SUBTITLE, 0);
    // A reader's own change shows on the chart too.
    await island.getByRole('textbox', { name: 'Title' }).fill('Reader title');
    await userEvent.keyboard('{Enter}');
    await shows('Reader title', SAMPLE_SUBTITLE, 0);
  });

  it('a phone shows the chapter result on the live chart and the panel until Play', async () => {
    await page.viewport(390, 844);
    browserMatches('(pointer: coarse)', true);
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: FAST_TIMING });
    const island = await mount();
    await expect.element(control(island, 'Play')).toBeVisible();
    await expect
      .element(island.getByRole('region', { name: 'Chart' }).getByText(END.title, { exact: true }))
      .toBeVisible();
    await button(island, 'Next').click();
    await expect
      .poll(() => ({ images: images(island), ...read(island) }))
      .toMatchObject({
        images: [],
        title: 'Park visits peak in July',
        subtitle: 'Monthly visitors, 2025',
        current: 1,
      });
    await press(island, 'Play');
    await expect.poll(() => images(island)).toEqual([]);
  });

  it('on a phone, Play after a seek starts the chapter from its start, not from its result', async () => {
    await page.viewport(390, 844);
    browserMatches('(pointer: coarse)', true);
    // A long first move, so the panel can be read before the pointer reaches its target.
    const timing = { ...FAST_TIMING, moveMs: 5_000 };
    holdClock({ script: WALKTHROUGH_SCRIPT, timing });
    const island = await mount({ timing });
    await expect.element(control(island, 'Play')).toBeVisible();
    await button(island, 'Next').click();
    await expect
      .poll(() => read(island))
      .toEqual({
        title: 'Park visits peak in July',
        subtitle: 'Monthly visitors, 2025',
        undo: 'Undo: Set the description to “Monthly visitors, 2025”',
        current: 1,
        count: '2 of 3',
      });
    const pointer = island.getByRole('img', { name: 'Demo pointer', includeHidden: true });
    expect(pointer.element().checkVisibility({ visibilityProperty: true })).toBe(false);
    await press(island, 'Play');
    await expect.element(control(island, 'Pause')).toBeVisible();
    await expect
      .poll(() => pointer.element().checkVisibility({ visibilityProperty: true }))
      .toBe(true);
    await expect
      .poll(() => read(island))
      .toEqual({
        title: 'Park visits peak in July',
        subtitle: SAMPLE_SUBTITLE,
        undo: 'Undo: Set the title to “Park visits peak in July”',
        current: 1,
        count: '2 of 3',
      });
    await playUntil(control(island, 'Replay'), { stepMs: 50 });
    expect(read(island)).toEqual({ ...END, current: 2, count: '3 of 3' });
  });

  describe('on a phone, where a seek shows the chapter result and Play re-seeks to its start', () => {
    const RESULT_2 = {
      title: 'Park visits peak in July',
      subtitle: 'Monthly visitors, 2025',
      undo: 'Undo: Set the description to “Monthly visitors, 2025”',
      current: 1,
      count: '2 of 3',
    };

    async function phoneOnChapterTwo(gate: ReturnType<typeof seekGate>) {
      await page.viewport(390, 844);
      browserMatches('(pointer: coarse)', true);
      holdClock({ script: WALKTHROUGH_SCRIPT, timing: FAST_TIMING });
      const island = await mount({ afterSeek: gate.afterSeek });
      await expect.element(control(island, 'Play')).toBeVisible();
      await button(island, 'Next').click();
      await expect.poll(() => read(island)).toEqual(RESULT_2);
      return island;
    }

    it('a seek made while Play was re-seeking wins: the run never starts from the later chapter', async () => {
      const gate = seekGate();
      const island = await phoneOnChapterTwo(gate);
      const release = gate.hold(1);
      await press(island, 'Play');
      await button(island, WALKTHROUGH_CAPTIONS[2]).click();
      await expect.poll(() => read(island)).toEqual({ ...END, current: 2, count: '3 of 3' });
      release();
      await afterRelease();
      await expect.element(control(island, 'Play')).toBeVisible();
      expect(control(island, 'Pause').query()).toBeNull();
      expect(read(island)).toEqual({ ...END, current: 2, count: '3 of 3' });
    });

    it('a seek that finishes after a later one leaves the later chapter on the panel', async () => {
      const gate = seekGate();
      const island = await phoneOnChapterTwo(gate);
      await button(island, WALKTHROUGH_CAPTIONS[0]).click();
      await expect.poll(() => read(island).current).toBe(0);
      const release = gate.hold(2);
      await button(island, WALKTHROUGH_CAPTIONS[1]).click();
      await button(island, WALKTHROUGH_CAPTIONS[2]).click();
      await expect.poll(() => read(island)).toEqual({ ...END, current: 2, count: '3 of 3' });
      release();
      await afterRelease();
      await expect.element(control(island, 'Play')).toBeVisible();
      expect(read(island)).toEqual({ ...END, current: 2, count: '3 of 3' });
    });

    it('Play pressed during a seek waits for it instead of playing against the old result', async () => {
      const gate = seekGate();
      const island = await phoneOnChapterTwo(gate);
      const release = gate.hold(1);
      await button(island, 'Back').click();
      await press(island, 'Play');
      release();
      await afterRelease();
      await expect
        .poll(() => read(island))
        .toEqual({
          title: 'Park visits peak in July',
          subtitle: SAMPLE_SUBTITLE,
          undo: 'Undo: Set the title to “Park visits peak in July”',
          current: 0,
          count: '1 of 3',
        });
      await expect.element(control(island, 'Play')).toBeVisible();
      expect(control(island, 'Pause').query()).toBeNull();
    });

    it('Play does not run from chapter 1 when the re-seek to the chapter failed', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      onTestFinished(() => errors.mockRestore());
      const gate = seekGate();
      const island = await phoneOnChapterTwo(gate);
      gate.fail(1);
      await press(island, 'Play');
      await expect.element(control(island, 'Play')).toBeVisible();
      expect(control(island, 'Pause').query()).toBeNull();
      // The failed redraw leaves the panel as it got it; what matters is that the chapter is still 2 and nothing plays.
      expect(read(island)).toMatchObject({ current: 1, count: '2 of 3' });
      expect(errors.mock.calls.map(([message]) => message)).toEqual([
        `The ${WALKTHROUGH_TITLE} demo could not seek to chapter 1.`,
      ]);
    });
  });

  it('a chapter whose result cannot be shown to measure the panel still leaves the panel on the end state', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => errors.mockRestore());
    const island = await mount({ failResult: 2 });
    await expect.element(control(island, 'Play')).toBeVisible();
    expect(read(island)).toEqual({ ...END, current: 0, count: '1 of 3' });
    expect(errors.mock.calls.map(([message]) => message)).toEqual([
      'The test/walkthrough walkthrough could not show the result of chapter 3 to measure its panel.',
    ]);
  });

  it('Back to step 1 keeps the frame as tall as it was, though that chapter start is the panel tallest state', async () => {
    const island = await mount({ startNote: true });
    await expect.element(control(island, 'Play')).toBeVisible();
    const height = () => Math.round(island.element().getBoundingClientRect().height);
    const before = height();
    await button(island, WALKTHROUGH_CAPTIONS[2]).click();
    await expect.poll(() => read(island).current).toBe(2);
    expect(height()).toBe(before);
    await button(island, WALKTHROUGH_CAPTIONS[0]).click();
    await expect
      .poll(() => read(island))
      .toMatchObject({ undo: 'Undo: Set the title to “Park visits peak in July”', current: 0 });
    expect(height()).toBe(before);
  });

  it('a failed draw shows only the failure text in place of Play, and logs the error', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => errors.mockRestore());
    const island = await mount({ brokenChart: true });
    await expect.element(island.getByText(CHART_FAILED_TEXT)).toBeVisible();
    expect(control(island, 'Play').query()).toBeNull();
    expect(chartShows(island, END.title)).toBe(false);
    expect(
      island.getByRole('region', { name: 'Chart' }).element().getBoundingClientRect().height,
    ).toBe(448);
    expect(images(island)).toEqual([]);
    expect(errors).toHaveBeenCalledWith(expect.stringMatching(/chart did not draw/));
    await button(island, 'Next').click();
    await expect
      .poll(() => ({ images: images(island), ...read(island) }))
      .toMatchObject({
        images: [],
        title: 'Park visits peak in July',
        subtitle: 'Monthly visitors, 2025',
        current: 1,
      });
  });

  it('Tab follows the control bar then the step list; arrows move between steps, Enter seeks', async () => {
    const island = await mount();
    await expect.element(control(island, 'Play')).toBeVisible();
    (control(island, 'Play').element() as HTMLElement).focus();
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      await userEvent.keyboard('{Tab}');
      order.push(document.activeElement?.textContent ?? '');
    }
    expect(order).toEqual(['Back', 'Next', 'Open in the editor', WALKTHROUGH_CAPTIONS[0]]);
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement?.textContent).toBe(WALKTHROUGH_CAPTIONS[1]);
    expect(read(island).current).toBe(0);
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    expect(document.activeElement?.textContent).toBe(WALKTHROUGH_CAPTIONS[2]);
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => read(island).current).toBe(2);
    expect(document.activeElement?.textContent).toBe(WALKTHROUGH_CAPTIONS[2]);
    await userEvent.keyboard('{ArrowLeft}');
    expect(document.activeElement?.textContent).toBe(WALKTHROUGH_CAPTIONS[1]);
  });

  it('Play on a second walkthrough pauses the first', async () => {
    await page.viewport(1280, 2400);
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: SLOW });
    await render(
      <>
        <WalkthroughFixture label="first" timing={SLOW} />
        <WalkthroughFixture label="second" timing={SLOW} />
      </>,
    );
    const [first, second] = [0, 1].map((n) =>
      page.getByRole('group', { name: `Walkthrough: ${WALKTHROUGH_TITLE}` }).nth(n),
    );
    await press(first, 'Play');
    await expect.element(control(first, 'Pause')).toBeVisible();
    await press(second, 'Play');
    await expect.element(control(second, 'Pause')).toBeVisible();
    await expect.element(control(first, 'Play')).toBeVisible();
  });
});
