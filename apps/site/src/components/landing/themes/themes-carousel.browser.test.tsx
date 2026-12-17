/**
 * The themes carousel in Chromium, with stand-ins for the build-time renders.
 * Where a test needs time to pass to show something didn't move, a second,
 * running carousel beside it is the clock: once that one has moved on twice,
 * the first has had two intervals to move and didn't.
 */

import '@steamfield/ui/reveal/styles.css';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { type ThemeLabel, ThemesCarousel } from './ThemesCarousel';
import '../../../styles/global.css';
import { preferReducedMotion, region } from '../../../demo/test/landing-demo';

const DEMO_ID = demoEntry('landing/themes').id;
const THEMES: ThemeLabel[] = [
  { id: 'broadsheet', name: 'Broadsheet', note: 'Built into the editor' },
  { id: 'quarterly', name: 'Quarterly', note: 'quarterly.theme.json' },
  { id: 'loud', name: 'Loud', note: 'loud.theme.json' },
];

/** Long enough for the frames to settle between moves on CI, short enough to watch three. */
const INTERVAL = 600;

function Island({ label, interval = INTERVAL }: { label: string; interval?: number }) {
  // As Themes.astro passes each slot: the theme drawn narrow and wide, one shown at a time.
  const stand = (name: string) => (
    <div className="themes-drawings">
      <div data-render="narrow">
        <svg
          role="img"
          aria-label={`${name} render`}
          viewBox="0 0 340 400"
          width="340"
          height="400"
        />
      </div>
      <div data-render="wide">
        <svg
          role="img"
          aria-label={`${name} render`}
          viewBox="0 0 640 420"
          width="640"
          height="420"
        />
      </div>
    </div>
  );
  return (
    <section aria-label={label}>
      <ThemesCarousel
        themes={THEMES}
        aspect={420 / 640}
        interval={interval}
        slide0={stand('Broadsheet')}
        slide1={stand('Quarterly')}
        slide2={stand('Loud')}
      />
    </section>
  );
}

/** The theme names, each with whether it is the one in focus. */
function names(carousel: Locator): [string, boolean][] {
  return carousel
    .getByRole('button', { name: /^(Broadsheet|Quarterly|Loud)$/ })
    .elements()
    .map((button) => [button.textContent ?? '', button.getAttribute('aria-pressed') === 'true']);
}

/** The name of the theme in focus. */
function inFocus(carousel: Locator): string | undefined {
  return names(carousel).find(([, focused]) => focused)?.[0];
}

/** Waits until `clock` has moved focus twice from where it is now. */
async function twoMovesOf(clock: Locator): Promise<void> {
  const order = THEMES.map((theme) => theme.name);
  const start = order.indexOf(inFocus(clock) ?? '');
  await expect.poll(() => inFocus(clock)).toBe(order[(start + 1) % order.length]);
  await expect.poll(() => inFocus(clock)).toBe(order[(start + 2) % order.length]);
}

/** Moves the pointer off every carousel, as a reader does once they've looked. */
async function pointerAway(): Promise<void> {
  await userEvent.hover(page.getByText('Elsewhere', { exact: true }));
}

/** A spot outside the carousels for the pointer to rest on. */
function Elsewhere() {
  return <p>Elsewhere</p>;
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the themes carousel', () => {
  it('waits for its frame to finish entering before the CSS dwell runs', async () => {
    document.documentElement.setAttribute('data-motion-ready', 'true');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    await render(
      <>
        <div data-reveal="">
          <div data-motion="scale-in-media">
            <Island label="Entering" />
          </div>
        </div>
        <Elsewhere />
      </>,
    );
    await pointerAway();
    const carousel = region('Entering');
    const progress = () =>
      carousel
        .getByRole('list')
        .element()
        .getAnimations({ subtree: true })
        .find(
          (animation) =>
            animation instanceof CSSAnimation && animation.animationName === 'themes-progress',
        );
    await expect.poll(() => progress()?.playState).toBe('paused');
    const frame = carousel.element().closest('[data-motion]');
    if (!frame) throw new Error('The carousel must have an entrance frame.');
    frame.closest('[data-reveal]')?.setAttribute('data-revealed', 'true');
    const entrance = frame
      .getAnimations()
      .filter((animation) => animation instanceof CSSTransition);
    expect(entrance.length).toBeGreaterThan(0);
    await expect.poll(() => Number(entrance[0]?.currentTime ?? 0)).toBeGreaterThan(240);
    expect(entrance.map(({ playState }) => playState)).toContain('running');
    expect(progress()?.playState).toBe('paused');
    await Promise.all(entrance.map((animation) => animation.finished));
    await expect.poll(() => progress()?.playState).toBe('running');
    await expect.poll(() => inFocus(carousel)).toBe('Quarterly');
  });

  it('holds the CSS dwell while the tab is hidden and resumes when it returns', async () => {
    await render(
      <>
        <Island label="Tab visibility" interval={60_000} />
        <Elsewhere />
      </>,
    );
    await pointerAway();
    const carousel = region('Tab visibility');
    const progress = () =>
      carousel
        .getByRole('list')
        .element()
        .getAnimations({ subtree: true })
        .find(
          (animation) =>
            animation instanceof CSSAnimation && animation.animationName === 'themes-progress',
        );
    await expect.poll(() => progress()?.playState).toBe('running');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    onTestFinished(() => visibility.mockRestore());
    document.dispatchEvent(new Event('visibilitychange'));
    await expect.poll(() => progress()?.playState).toBe('paused');
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await expect.poll(() => progress()?.playState).toBe('running');
  });

  it('reports the reader’s Pause, Play and theme choice with the registered demo id', async () => {
    const sdk = fakeSdk();
    await initAnalytics({ key: 'test-key', site: 'openstudio' }, sdk.load);
    sdk.fireLoaded();
    await render(<Island label="Analytics" interval={60_000} />);
    const carousel = region('Analytics');
    await carousel.getByRole('button', { name: 'Pause the themes' }).click();
    await carousel.getByRole('button', { name: 'Play the themes' }).click();
    await carousel.getByRole('button', { name: 'Loud', exact: true }).click();
    expect(names(carousel)).toEqual([
      ['Broadsheet', false],
      ['Quarterly', false],
      ['Loud', true],
    ]);
    expect(sdk.calls.filter((call) => call[1] === 'demo_interacted')).toEqual(
      ['pause', 'play', 'seek'].map((action) => [
        'capture',
        'demo_interacted',
        {
          demo: DEMO_ID,
          page: location.pathname,
          action,
          ...(action === 'seek' ? { chapter: 2 } : {}),
        },
      ]),
    );
  });

  it('moves focus to the next theme each interval, back to the first after the last, at one height', async () => {
    await render(
      <>
        <Island label="Cycling" />
        <Elsewhere />
      </>,
    );
    await pointerAway();
    const carousel = region('Cycling');
    const stage = carousel.getByRole('list', { name: 'The chart in three themes' });
    expect(names(carousel)).toEqual([
      ['Broadsheet', true],
      ['Quarterly', false],
      ['Loud', false],
    ]);
    const heights = new Set<number>();
    const observer = new ResizeObserver(([entry]) => {
      if (entry) heights.add(Math.round(entry.target.getBoundingClientRect().height));
    });
    onTestFinished(() => observer.disconnect());
    observer.observe(stage.element());
    for (const name of ['Quarterly', 'Loud', 'Broadsheet']) {
      await expect.poll(() => inFocus(carousel)).toBe(name);
    }
    expect(heights.size).toBe(1);
  });

  it('gives the theme in focus most of the row from 64rem, and only it an open chart below', async () => {
    await render(<Island label="Sizes" interval={60_000} />);
    const carousel = region('Sizes');
    const width = (name: string) =>
      Math.round(
        carousel
          .getByRole('img', { name: `${name} render` })
          .element()
          .getBoundingClientRect().width,
      );
    expect(width('Broadsheet')).toBeGreaterThan(2 * width('Quarterly'));
    expect(width('Quarterly')).toBe(width('Loud'));

    await page.viewport(390, 900);
    // Stacked: the theme in focus is a row with its chart open, the others only their captions.
    const rows = () =>
      carousel
        .getByRole('listitem')
        .elements()
        .map((row) => Math.round(row.getBoundingClientRect().height));
    await expect.poll(() => rows()[0]).toBeGreaterThan(200);
    const [open, ...closed] = rows();
    expect({ open: (open ?? 0) > 200, closed: closed.map((height) => height < 80) }).toEqual({
      open: true,
      closed: [true, true],
    });
  });

  it('Pause holds the theme in focus, and Play moves on from it', async () => {
    await render(
      <>
        <Island label="Paused" />
        <Island label="Clock" />
      </>,
    );
    const paused = region('Paused');
    await paused.getByRole('button', { name: 'Pause the themes' }).click();
    // The first interval may already have elapsed by the time the browser delivers Pause.
    const order = THEMES.map((theme) => theme.name);
    const held = inFocus(paused) ?? '';
    expect(order).toContain(held);

    await twoMovesOf(region('Clock'));
    expect(inFocus(paused)).toBe(held);
    await paused.getByRole('button', { name: 'Play the themes' }).click();
    const next = order[(order.indexOf(held) + 1) % order.length];
    await expect.poll(() => inFocus(paused)).toBe(next);
    await expect.element(paused.getByRole('button', { name: 'Pause the themes' })).toBeVisible();
  });

  it('a reader picks a theme by its name, and focus moves on from there', async () => {
    await render(
      <>
        <Island label="Picked" />
        <Elsewhere />
      </>,
    );
    const carousel = region('Picked');
    const loud = carousel.getByRole('button', { name: 'Loud', exact: true });
    await loud.click();
    // A pointer resting on the stage holds it; the reader moves on.
    await pointerAway();
    expect(names(carousel)).toEqual([
      ['Broadsheet', false],
      ['Quarterly', false],
      ['Loud', true],
    ]);
    await expect.poll(() => inFocus(carousel)).toBe('Broadsheet');
  });

  it('holds while keyboard focus is inside it', async () => {
    await render(
      <>
        <Island label="Focused" />
        <Island label="Clock" />
        <Elsewhere />
      </>,
    );
    await pointerAway();
    const focused = region('Focused');
    await userEvent.tab();
    await expect
      .element(focused.getByRole('button', { name: 'Broadsheet', exact: true }))
      .toHaveFocus();

    await twoMovesOf(region('Clock'));
    expect(inFocus(focused)).toBe('Broadsheet');
  });

  it('waits until it is on screen', async () => {
    await render(
      <>
        <Island label="Clock" />
        <div style={{ height: 3000 }} />
        <Island label="Below" />
        <Elsewhere />
      </>,
    );
    const below = region('Below');
    await twoMovesOf(region('Clock'));
    expect(inFocus(below)).toBe('Broadsheet');

    below.element().scrollIntoView();
    await pointerAway();
    await expect.poll(() => inFocus(below)).toBe('Quarterly');
  });

  it('names each figure by its own theme button when two carousels share a page', async () => {
    await render(
      <>
        <Island label="One" interval={60_000} />
        <Island label="Two" interval={60_000} />
      </>,
    );
    const two = region('Two');
    const labelledBy = two
      .getByRole('figure', { name: 'Loud' })
      .element()
      .getAttribute('aria-labelledby');
    expect(document.getElementById(labelledBy ?? '')).toBe(
      two.getByRole('button', { name: 'Loud', exact: true }).element(),
    );
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('under reduced motion has no Pause, and the names still pick a theme', async () => {
    preferReducedMotion();
    await render(<Island label="Still" />);
    const carousel = region('Still');
    await expect
      .element(carousel.getByRole('button', { name: 'Broadsheet', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    expect(carousel.getByRole('button', { name: /the themes$/ }).elements()).toEqual([]);
    await carousel.getByRole('button', { name: 'Quarterly', exact: true }).click();
    expect(inFocus(carousel)).toBe('Quarterly');
  });
});
