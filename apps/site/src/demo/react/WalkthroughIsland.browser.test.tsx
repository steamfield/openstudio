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
import {
  type FixtureOptions,
  fixtureStills,
  WalkthroughFixture,
} from '../test/fixture/WalkthroughFixture';
import {
  WALKTHROUGH_CAPTIONS,
  WALKTHROUGH_SCRIPT,
  WALKTHROUGH_TITLE,
} from '../test/fixture/walkthrough-fixture';
import { browserMatches, holdClock, playUntil, preferReducedMotion } from '../test/landing-demo';
import { FAST_TIMING } from '../test/timing';
import { CHART_FAILED_TEXT, INERT_HINT } from './WalkthroughIsland';

const STILLS = fixtureStills();
const SLOW = { ...FAST_TIMING, perCharacterMs: 200 };
const SAMPLE_TITLE = 'Amazon pulls away from its peers';
const SAMPLE_SUBTITLE = 'Annual revenue, 2019–2024 · $ billions';

afterEach(() => page.viewport(1280, 900));

async function mount(options: FixtureOptions = {}) {
  const label = options.label ?? WALKTHROUGH_TITLE;
  await render(
    <WalkthroughFixture stills={STILLS} label={label} timing={FAST_TIMING} {...options} />,
  );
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

const still = (island: Locator) =>
  island
    .getByRole('img')
    .elements()
    .filter((image) => image instanceof HTMLImageElement)
    .map((image) => image.alt);

/** The chart's drawn text naming `title`; the fields hold theirs as values, not text. */
const chartShows = (island: Locator, title: string) =>
  island.getByText(title, { exact: true }).elements().length > 0;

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
  it('before Play shows the end still, step 1 current and Play, and never starts by itself', async () => {
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: FAST_TIMING });
    const island = await mount();
    await expect.element(control(island, 'Play')).toBeVisible();
    expect(still(island)).toEqual(['Still 3: Visits peak in July']);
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
    const said = recordAnnouncements(island);
    await press(island, 'Play');
    await expect.element(control(island, 'Pause')).toBeVisible();
    expect(still(island)).toEqual([]);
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
    await render(<WalkthroughFixture stills={STILLS} timing={SLOW} />);
    const island = page.getByRole('group', { name: `Walkthrough: ${WALKTHROUGH_TITLE}` });
    await press(island, 'Play');
    await vi.advanceTimersByTimeAsync(300);
    await press(island, 'Pause');
    const held = read(island);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(read(island)).toEqual(held);
    await expect.element(control(island, 'Play')).toBeVisible();
  });

  it('a step seeks to its checkpoint at once, announces it and keeps focus and scroll', async () => {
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
        subtitle: SAMPLE_SUBTITLE,
        undo: 'Undo: Set the title to “Park visits peak in July”',
        current: 1,
        count: '2 of 3',
      });
    expect(document.activeElement).toBe(element);
    expect({ x: scrollX, y: scrollY }).toEqual(scroll);
    expect(said()).toEqual([`Step 2 of 3: ${WALKTHROUGH_CAPTIONS[1]}`]);
    await button(island, 'Back').click();
    await expect.poll(() => read(island).current).toBe(0);
    expect(read(island)).toMatchObject({ title: SAMPLE_TITLE, undo: 'Nothing to undo yet' });
    await expect.element(control(island, 'Play')).toBeVisible();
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
    expect(still(island)).toEqual(['Still 3: Visits peak in July']);
    const shows = (title: string, subtitle: string, current: number) =>
      expect
        .poll(() => ({ still: still(island), chart: chartShows(island, title), ...read(island) }))
        .toMatchObject({ still: [], chart: true, title, subtitle, current });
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

  it('a phone shows the chapter result on the still and the panel until Play', async () => {
    await page.viewport(390, 844);
    browserMatches('(pointer: coarse)', true);
    holdClock({ script: WALKTHROUGH_SCRIPT, timing: FAST_TIMING });
    const island = await mount();
    await expect.element(control(island, 'Play')).toBeVisible();
    await button(island, 'Next').click();
    await expect
      .poll(() => ({ still: still(island), ...read(island) }))
      .toMatchObject({
        still: ['Still 2: Park visits peak in July'],
        title: 'Park visits peak in July',
        subtitle: 'Monthly visitors, 2025',
        current: 1,
      });
    await press(island, 'Play');
    await expect.poll(() => still(island)).toEqual([]);
  });

  it('on a phone, Play after a seek starts the chapter from its start, not from the result the still showed', async () => {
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

  it('a failed draw shows the still and says so in place of Play, and logs the error', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => errors.mockRestore());
    const island = await mount({ brokenChart: true });
    await expect.element(island.getByText(CHART_FAILED_TEXT)).toBeVisible();
    expect(control(island, 'Play').query()).toBeNull();
    expect(still(island)).toEqual(['Still 3: Visits peak in July']);
    expect(errors).toHaveBeenCalledWith(expect.stringMatching(/chart did not draw/));
    await button(island, 'Next').click();
    await expect
      .poll(() => ({ still: still(island), ...read(island) }))
      .toMatchObject({
        still: ['Still 2: Park visits peak in July'],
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
        <WalkthroughFixture stills={STILLS} label="first" timing={SLOW} />
        <WalkthroughFixture stills={STILLS} label="second" timing={SLOW} />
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
