/**
 * Playing a script: every step on its target, errors, reader takeover, reduced motion, viewport and entrance gates, Pause and Replay.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { loadMotionTools } from '../../scripts/motion/register';
import { COARSE_POINTER_QUERY, type DemoTiming, resolveTarget } from '..';
import {
  browserMatches,
  control,
  cursorIn,
  END,
  FAST,
  FIRST_LETTER,
  Fixture,
  island,
  MISNAMED,
  pressByKeyboard,
  SCRIPT,
  START,
  STEADY,
  seen,
  switchablePointer,
  TYPING,
  typedUpTo,
  view,
  whenInViewport,
  whenUnderHalfInView,
} from './demo-pointer.test-support';
import { holdClock, playUntil } from './landing-demo';
import { scriptTargets } from './script-targets';

/** A short settle deadline, for the redraw that never comes. */
const SHORT_SETTLE: Partial<DemoTiming> = { ...FAST, settleTimeoutMs: 1000 };

/** Puts the island's server markup on the page, unhydrated, beside the live one; removed after the test. */
function showServerRender(): Locator {
  const host = document.createElement('div');
  host.innerHTML = renderToString(<Fixture label="Server render" />);
  document.body.append(host);
  onTestFinished(() => host.remove());
  return island('Server render');
}

/**
 * A finger on `element`'s center through Chromium's touch input: a tap, or a
 * swipe of `swipeBy` px upward, which the browser takes as a scroll, not a tap.
 */
async function touch(element: Element, swipeBy = 0) {
  const frame = window.frameElement?.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  const x = (frame?.left ?? 0) + box.left + box.width / 2;
  const y = (frame?.top ?? 0) + box.top + box.height / 2;
  const session = cdp();
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 4 && swipeBy > 0; step++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - (swipeBy * step) / 4 }],
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

describe('the demo pointer player', () => {
  test('plays every step on its target and ends in the state the server renders', async () => {
    const error = vi.spyOn(console, 'error');
    const server = showServerRender();
    const live = island('Live');
    // Every chart type the island shows, recorded as it changes, so the reset to the script's
    // start counts even when a loaded machine checks after the script has moved past it.
    const shown: string[] = [];
    const observer = new MutationObserver(() => {
      const text = live.getByText(/^Chart type: /).query()?.textContent ?? null;
      if (text !== null && shown.at(-1) !== text) shown.push(text);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    try {
      await render(<Fixture label="Live" timing={STEADY} />);
      await expect.element(control(live, 'Replay demo')).toBeVisible();
    } finally {
      observer.disconnect();
    }
    // The player resets the island to the script's start before it plays, then plays to the end.
    expect(shown).toEqual([
      'Chart type: Grouped column',
      'Chart type: Line',
      'Chart type: Grouped column',
    ]);

    // The typing's commit wrote over the island's state as the click before it had left it.
    expect(seen(live)).toEqual(seen(server));
    expect(seen(live)).toEqual(view(END));
    expect(error).not.toHaveBeenCalled();
    // Each target resolves to the element a role query finds.
    const root = live.element();
    for (const target of scriptTargets(SCRIPT)) {
      const byRole = live.getByRole(target.role as 'button', { name: target.name, exact: true });
      expect(resolveTarget(root, target)).toBe(byRole.element());
    }
  });

  test('a target missing from the island stops the script with an error naming its role and name', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(<Fixture label="Misnamed" script={MISNAMED} />);
    const misnamed = island('Misnamed');
    await expect.element(control(misnamed, 'Replay demo')).toBeVisible();

    const message =
      'The demo script points at button "Stacked area", but the island has no such control. Rename the step\'s target to match the control\'s role and accessible name.';
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toBe(
      'The Misnamed demo stopped before its end, so it shows its end state.',
    );
    expect(String(error.mock.calls[0]?.[1])).toBe(`DemoTargetError: ${message}`);
    expect(seen(misnamed)).toEqual(view(END));
    expect(() =>
      resolveTarget(misnamed.element(), { role: 'button', name: /^(Line|Grouped column)$/ }),
    ).toThrow(
      'The demo script points at button /^(Line|Grouped column)$/, which matches 2 controls in the island. Give the target a name only one of them has.',
    );
  });

  test('a redraw that never comes stops the script at its deadline with an error naming the step', async () => {
    holdClock();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(<Fixture label="Undrawn" timing={SHORT_SETTLE} neverDrawn />);
    const undrawn = island('Undrawn');
    await expect.element(undrawn.getByText(`Chart type: ${END.chartType}`)).toBeVisible();
    await vi.advanceTimersByTimeAsync(1000);
    await expect.element(control(undrawn, 'Replay demo')).toBeVisible();

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toBe(
      'The Undrawn demo stopped before its end, so it shows its end state.',
    );
    expect(String(error.mock.calls[0]?.[1])).toBe(
      "DemoSettleError: Step 2's settle waited 1000 ms and the island's settle() never resolved. Make it resolve once the chart has redrawn, as a mount's whenDrawn() does.",
    );
    expect(seen(undrawn)).toEqual(view(END));
  });

  test('a control the island redraws while the pointer travels to it still takes the click', async () => {
    const error = vi.spyOn(console, 'error');
    await render(<Fixture label="Redrawn" redrawEachFrame />);
    const redrawn = island('Redrawn');
    await expect.element(control(redrawn, 'Replay demo')).toBeVisible();

    expect(seen(redrawn)).toEqual(view(END));
    expect(error).not.toHaveBeenCalled();
  });

  test('a new script array and timing on every render neither restart nor replay the demo', async () => {
    holdClock();
    await render(<Fixture label="Fresh" timing={TYPING} fresh />);
    const fresh = island('Fresh');
    // Every scripted step re-renders the island; the script carries on through them, typing as it goes.
    await typedUpTo(fresh.getByRole('textbox', { name: 'Title' }), 'R');
    expect(seen(fresh)).toEqual(view(FIRST_LETTER));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(fresh, 'Replay demo')).toBeVisible();
    expect(seen(fresh)).toEqual(view(END));

    await userEvent.click(fresh.getByRole('button', { name: 'Line' }));
    await expect.element(fresh.getByText('Chart type: Line')).toBeVisible();
    await expect.element(control(fresh, 'Replay demo')).toBeVisible();
    expect(seen(fresh)).toEqual(view({ ...END, chartType: 'Line' }));
  });

  test('a pointer switching mid-play keeps the arrow and continues the current run', async () => {
    holdClock();
    const pointer = switchablePointer();
    const trace: string[] = [];
    await render(<Fixture label="Switched" timing={TYPING} trace={trace} />);
    const switched = island('Switched');
    const title = switched.getByRole('textbox', { name: 'Title' });
    await typedUpTo(title, 'R');
    expect(seen(switched)).toEqual(view(FIRST_LETTER));

    pointer.toCoarse();
    await typedUpTo(title, 'Re');
    expect(seen(switched)).toEqual(view({ ...FIRST_LETTER, draft: 'Re' }));
    await expect.element(cursorIn(switched)).toBeVisible();
    expect(trace).toEqual(['reset', 'click:Grouped column', 'type:R', 'type:Re']);
    await playUntil(control(switched, 'Replay demo'));
    expect(seen(switched)).toEqual(view(END));
  });

  test("the reader's press mid-script stops it for good, and the island and control stay theirs", async () => {
    holdClock();
    await render(<Fixture label="Pressed" timing={TYPING} />);
    const pressed = island('Pressed');
    const field = pressed.getByRole('textbox', { name: 'Title' });
    await typedUpTo(field, 'R');

    await pressByKeyboard(pressed.getByRole('button', { name: 'Line' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(pressed)).toEqual(view({ ...FIRST_LETTER, chartType: 'Line' }));
    await expect.element(control(pressed, 'Replay demo')).toBeVisible();
    await expect.element(cursorIn(pressed)).not.toBeVisible();

    await userEvent.click(pressed.getByRole('button', { name: 'Download PNG' }));
    await expect.element(pressed.getByText('Downloads: 1')).toBeVisible();
    await userEvent.click(control(pressed, 'Replay demo'));
    await expect.element(field).toHaveValue('R');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(pressed, 'Replay demo')).toBeVisible();
    expect(seen(pressed)).toEqual(view(END, 1));
  });

  test('a finger swiping across the island scrolls past without stopping it; a tap stops it', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Fixture label="Swiped" timing={TYPING} />);
    const swiped = island('Swiped');
    const field = swiped.getByRole('textbox', { name: 'Title' });
    await typedUpTo(field, 'R');

    await touch(swiped.getByRole('button', { name: 'Line' }).element(), 80);
    await vi.advanceTimersByTimeAsync(200);
    await expect.element(field).toHaveValue('Re');
    await expect.element(control(swiped, 'Pause demo')).toBeVisible();

    await touch(swiped.getByRole('button', { name: 'Line' }).element());
    await expect.element(control(swiped, 'Replay demo')).toBeVisible();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(swiped)).toEqual(view({ ...FIRST_LETTER, chartType: 'Line', draft: 'Re' }));
  });

  test('under reduced motion there is no cursor or control and the end state shows at once', async () => {
    browserMatches('(prefers-reduced-motion: no-preference)', false);
    await render(<Fixture label="Reduced" />);
    const reduced = island('Reduced');
    expect(seen(reduced)).toEqual(view(END));
    // Give the motion path every chance it would have had: GSAP loaded and a frame rendered.
    await loadMotionTools();
    await new Promise(requestAnimationFrame);

    expect(cursorIn(reduced).query()).toBeNull();
    expect(reduced.getByRole('button', { name: /demo$/ }).query()).toBeNull();
    expect(seen(reduced)).toEqual(view(END));
  });

  test('an island off screen, or less than half in view, waits in its start state until half of it shows', async () => {
    await render(
      <>
        <Fixture label="Above" />
        {/* A 40px window onto the island: on screen, but well under half of it. */}
        <section aria-label="Peek" style={{ height: '40px', overflow: 'hidden' }}>
          <Fixture label="Peeking" />
        </section>
        <div style={{ height: '3000px' }} />
        <Fixture label="Below" />
      </>,
    );
    const below = island('Below');
    const peeking = island('Peeking');
    // Above playing to its end is the time the other two had to start, had they been allowed.
    await expect.element(control(island('Above'), 'Replay demo')).toBeVisible();
    for (const waiting of [below, peeking]) {
      expect(seen(waiting)).toEqual(view(START));
      await expect.element(cursorIn(waiting)).not.toBeVisible();
    }

    below.element().scrollIntoView({ block: 'center' });
    await expect.element(control(below, 'Replay demo')).toBeVisible();
    expect(seen(below)).toEqual(view(END));
    expect(seen(peeking)).toEqual(view(START));

    window.scrollTo(0, 0);
    const peek = page.getByRole('region', { name: 'Peek' }).element() as HTMLElement;
    peek.style.height = 'auto';
    await expect.element(control(peeking, 'Replay demo')).toBeVisible();
    expect(seen(peeking)).toEqual(view(END));
  });

  test("an island waits for its section's entrance: revealed and its transition ended", async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    const styles = document.createElement('style');
    styles.textContent = `
      [data-reveal]:not([data-revealed]) [data-test-entering] { opacity: 0.2; }
      [data-test-entering] { transition: opacity 600ms linear; }
    `;
    document.head.append(styles);
    onTestFinished(() => {
      document.documentElement.removeAttribute('data-motion-ready');
      styles.remove();
    });
    await render(
      <>
        <Fixture label="First" />
        <section aria-label="Entrance" data-reveal>
          <div data-test-entering>
            <Fixture label="Entering" />
          </div>
        </section>
      </>,
    );
    const entering = island('Entering');
    // First playing to its end is the time Entering had to start, had it been allowed.
    await expect.element(control(island('First'), 'Replay demo')).toBeVisible();
    expect(seen(entering)).toEqual(view(START));

    let atTransitionEnd: ReturnType<typeof seen> | null = null;
    const frame = entering.element().parentElement as HTMLElement;
    frame.addEventListener('transitionend', () => {
      atTransitionEnd = seen(entering);
    });
    page.getByRole('region', { name: 'Entrance' }).element().setAttribute('data-revealed', 'true');
    await expect.element(control(entering, 'Replay demo')).toBeVisible();

    expect(atTransitionEnd).toEqual(view(START));
    expect(seen(entering)).toEqual(view(END));
  });

  test('an island waiting on an entrance plays once the reveal gate is dropped without a reveal', async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    await render(
      <>
        <Fixture label="First" />
        <section aria-label="Gated" data-reveal>
          <Fixture label="Gated island" />
        </section>
      </>,
    );
    const gated = island('Gated island');
    // First playing to its end is the time the gated island had to start, had it been allowed.
    await expect.element(control(island('First'), 'Replay demo')).toBeVisible();
    expect(seen(gated)).toEqual(view(START));

    // What the reveal gate does when the reveal module never loads, or reduced motion turns on.
    document.documentElement.removeAttribute('data-motion-ready');
    await expect.element(control(gated, 'Replay demo')).toBeVisible();
    expect(seen(gated)).toEqual(view(END));
  });

  test('a script holds while less than half its island is in view and continues when it is back', async () => {
    holdClock();
    await render(
      <>
        <Fixture label="Scrolled" timing={TYPING} />
        <div style={{ height: '3000px' }} />
      </>,
    );
    const scrolled = island('Scrolled');
    await typedUpTo(scrolled.getByRole('textbox', { name: 'Title' }), 'R');

    // A sliver of the island stays on screen: in view, but well under half of it.
    const element = scrolled.element();
    const under = whenUnderHalfInView(element);
    window.scrollTo(0, element.getBoundingClientRect().bottom + window.scrollY - 24);
    await under;
    expect(element.getBoundingClientRect().bottom).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(scrolled)).toEqual(view(FIRST_LETTER));

    const back = whenInViewport(element, true);
    window.scrollTo(0, 0);
    await back;
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(scrolled, 'Replay demo')).toBeVisible();
    expect(seen(scrolled)).toEqual(view(END));
  });

  test('a script holds while the tab is hidden and continues when it is shown again', async () => {
    holdClock();
    await render(<Fixture label="Backgrounded" timing={TYPING} />);
    const backgrounded = island('Backgrounded');
    await typedUpTo(backgrounded.getByRole('textbox', { name: 'Title' }), 'R');

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(backgrounded)).toEqual(view(FIRST_LETTER));

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(backgrounded, 'Replay demo')).toBeVisible();
    expect(seen(backgrounded)).toEqual(view(END));
  });

  test('playback follows no link and starts no download, while the controls still react', async () => {
    const linkClicks: { link: string; prevented: boolean }[] = [];
    const record = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (link)
        linkClicks.push({ link: link.textContent ?? '', prevented: event.defaultPrevented });
    };
    document.addEventListener('click', record);
    onTestFinished(() => document.removeEventListener('click', record));
    const hashBefore = window.location.hash;
    await render(<Fixture label="Links" />);
    const links = island('Links');
    await expect.element(control(links, 'Replay demo')).toBeVisible();

    expect(linkClicks).toEqual([
      { link: 'Open the editor', prevented: true },
      { link: 'Download CSV', prevented: true },
    ]);
    expect(window.location.hash).toBe(hashBefore);
    expect(seen(links)).toEqual(view(END));
    // A reader's own click on the same button downloads.
    await userEvent.click(links.getByRole('button', { name: 'Download PNG' }));
    await expect.element(links.getByText('Downloads: 1')).toBeVisible();
    expect(seen(links)).toEqual(view(END, 1));
  });

  test('a play leaves focus and the page scroll where they were', async () => {
    await render(
      <>
        <button type="button">Outside</button>
        <Fixture label="Still page" />
        <div style={{ height: '3000px' }} />
      </>,
    );
    const outside = page.getByRole('button', { name: 'Outside' }).element() as HTMLButtonElement;
    outside.focus();
    window.scrollTo(0, 24);
    const scrollBefore = window.scrollY;
    expect(scrollBefore).toBe(24);
    const region = island('Still page');
    await expect.element(control(region, 'Replay demo')).toBeVisible();

    expect(seen(region)).toEqual(view(END));
    expect(document.activeElement).toBe(outside);
    expect(window.scrollY).toBe(scrollBefore);
  });

  test('Pause holds the script where it is and Play continues it from there', async () => {
    holdClock();
    await render(<Fixture label="Paused" timing={TYPING} />);
    const paused = island('Paused');
    const field = paused.getByRole('textbox', { name: 'Title' });
    await typedUpTo(field, 'R');

    await pressByKeyboard(control(paused, 'Pause demo'));
    await expect.element(control(paused, 'Play demo')).toBeVisible();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(paused)).toEqual(view(FIRST_LETTER));

    await userEvent.click(control(paused, 'Play demo'));
    await expect.element(control(paused, 'Pause demo')).toBeVisible();
    await expect.element(field).toHaveValue('Re');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(paused, 'Replay demo')).toBeVisible();
    expect(seen(paused)).toEqual(view(END));
  });

  test("Replay puts the island back at the script's start and plays it again", async () => {
    await render(<Fixture label="Replayed" timing={STEADY} />);
    const replayed = island('Replayed');
    const replay = control(replayed, 'Replay demo');
    await expect.element(replay).toBeVisible();
    const field = replayed.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Mine');
    await userEvent.keyboard('{Enter}');
    await expect.element(replayed.getByRole('heading', { name: 'Mine' })).toBeVisible();

    await userEvent.click(replay);
    await expect.element(replayed.getByRole('heading', { name: START.title })).toBeVisible();
    await expect.element(replayed.getByText(`Chart type: ${START.chartType}`)).toBeVisible();
    await expect.element(replay).toBeVisible();
    expect(seen(replayed)).toEqual(view(END));
  });

  test('on a coarse pointer waits at the start until half in view, then autoplays with a travelling arrow', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    const server = showServerRender();
    await render(
      <section aria-label="Touch window" style={{ height: 40, overflow: 'hidden' }}>
        <Fixture label="Touch" timing={STEADY} />
      </section>,
    );
    const touchIsland = island('Touch');
    await expect.element(control(touchIsland, 'Pause demo')).toBeInTheDocument();
    expect(seen(touchIsland)).toEqual(view(START));
    expect(cursorIn(touchIsland).query()).not.toBeNull();
    expect(touchIsland.getByText('Docked: false').query()).not.toBeNull();
    island('Touch window').element().style.height = '400px';
    holdClock();
    await playUntil(control(touchIsland, 'Replay demo'));
    await expect.element(control(touchIsland, 'Replay demo')).toBeVisible();
    expect(seen(touchIsland)).toEqual(seen(server));
    expect(seen(touchIsland)).toEqual(view(END));
    expect(cursorIn(touchIsland).query()).not.toBeNull();
  });
});
