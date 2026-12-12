/**
 * A docs walkthrough in Chromium, part one: the states before Play, playing, pausing and seeking, keyboard order and a second walkthrough.
 * Driven through the fixture walkthrough; shared helpers are in WalkthroughIsland.test-support.tsx.
 */

import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { WalkthroughFixture } from '../test/fixture/WalkthroughFixture';
import {
  WALKTHROUGH_CAPTIONS,
  WALKTHROUGH_SCRIPT,
  WALKTHROUGH_TITLE,
} from '../test/fixture/walkthrough-fixture';
import { holdClock, playUntil, preferReducedMotion } from '../test/landing-demo';
import { FAST_TIMING } from '../test/timing';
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

afterEach(() => page.viewport(1280, 900));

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
