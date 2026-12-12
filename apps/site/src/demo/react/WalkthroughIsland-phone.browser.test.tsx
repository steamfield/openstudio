/**
 * A docs walkthrough in Chromium, part two: takeover, reduced motion, the phone's chapter results and Replay, and a failed draw.
 * Driven through the fixture walkthrough; shared helpers are in WalkthroughIsland.test-support.tsx.
 */

import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import {
  WALKTHROUGH_CAPTIONS,
  WALKTHROUGH_SCRIPT,
  WALKTHROUGH_TITLE,
} from '../test/fixture/walkthrough-fixture';
import { browserMatches, holdClock, playUntil, preferReducedMotion } from '../test/landing-demo';
import { FAST_TIMING } from '../test/timing';
import { CHART_FAILED_TEXT, INERT_HINT } from './WalkthroughIsland';
import {
  afterRelease,
  button,
  chartShows,
  control,
  END,
  images,
  mount,
  press,
  read,
  SLOW,
  seekGate,
} from './WalkthroughIsland.test-support';

const SAMPLE_SUBTITLE = 'Annual revenue, 2019–2024 · $ billions';

afterEach(() => page.viewport(1280, 900));

describe('WalkthroughIsland', () => {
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
});
