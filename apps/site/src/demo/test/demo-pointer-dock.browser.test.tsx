/**
 * Docking: measuring a dock as stacked or unstacked, docking on or off mid-play, reader input before motion tools load.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY } from '..';
import {
  browserMatches,
  captionIn,
  control,
  cursorIn,
  END,
  FIRST_LETTER,
  Fixture,
  island,
  START,
  seen,
  switchablePointer,
  TYPING,
  typedUpTo,
  view,
  whenInViewport,
} from './demo-pointer.test-support';
import { holdClock } from './landing-demo';

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

describe('touch playback and captions', () => {
  test.each([true, false])(
    'docked %s lets the stage decide when to play only while docked',
    async (docked) => {
      browserMatches(COARSE_POINTER_QUERY, true);
      holdClock();
      await render(<Fixture label="Docked" docked={docked} />);
      const region = island('Docked');
      await expect.element(control(region, 'Pause demo')).toBeVisible();
      await whenInViewport(region.element(), true);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      await vi.advanceTimersByTimeAsync(2000);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      if (docked) {
        expect(seen(region)).toEqual(view(START));
        expect(region.getByText('Player: waiting').query()).not.toBeNull();
        const stage = region.getByRole('region', { name: 'Stage' }).element();
        expect(stage.getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
        stage.scrollIntoView({ block: 'center' });
      }
      await expect
        .poll(async () => {
          await vi.advanceTimersByTimeAsync(500);
          return control(region, 'Replay demo').query() !== null;
        })
        .toBe(true);
      await expect.element(control(region, 'Replay demo')).toBeVisible();
      expect(seen(region)).toEqual(view(END));
    },
  );

  test('an unmeasured dock with no stage holds its end state without controls or a warning', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const warning = vi.spyOn(console, 'warn');
    await render(<Fixture label="Unmeasured" docked={null} nullStage />);
    const region = island('Unmeasured');
    await expect.element(cursorIn(region)).toBeInTheDocument();
    expect(seen(region)).toEqual(view(END));
    await whenInViewport(region.element(), true);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(region.getByText('Player: still', { exact: true })).toBeVisible();
    expect(seen(region)).toEqual(view(END));
    expect(region.getByText('Docked: false', { exact: true }).query()).not.toBeNull();
    expect(captionIn(region).element().textContent).toBe('null');
    expect(region.getByRole('button', { name: /^(Play|Pause|Replay) demo$/ }).query()).toBeNull();
    expect(warning.mock.calls).toEqual([]);
  });

  test('measuring a dock as stacked resets once and plays once when its stage comes into view', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const screen = await render(<Fixture label="Measured stage" docked={null} />);
    const region = island('Measured stage');
    await expect.element(cursorIn(region)).toBeInTheDocument();
    expect(seen(region)).toEqual(view(END));
    expect(region.getByText('Player: still', { exact: true }).query()).not.toBeNull();
    const shown = ['Chart type: Grouped column'];
    const observer = new MutationObserver(() => {
      const text = region.getByText(/^Chart type:/).element().textContent ?? '';
      if (shown.at(-1) !== text) shown.push(text);
    });
    observer.observe(region.element(), { subtree: true, childList: true, characterData: true });
    onTestFinished(() => observer.disconnect());
    await screen.rerender(<Fixture label="Measured stage" docked />);
    await expect.element(control(region, 'Pause demo')).toBeInTheDocument();
    expect(seen(region)).toEqual(view(START));
    expect(region.getByText('Docked: true', { exact: true }).query()).not.toBeNull();
    const stage = region.getByRole('region', { name: 'Stage' }).element();
    expect(stage.getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
    await whenInViewport(region.element(), true);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(region.getByText('Player: waiting', { exact: true })).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    stage.scrollIntoView({ block: 'center' });
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(500);
        return control(region, 'Replay demo').query() !== null;
      })
      .toBe(true);
    expect(seen(region)).toEqual(view(END));
    region.element().scrollIntoView({ block: 'start' });
    await whenInViewport(stage, false);
    stage.scrollIntoView({ block: 'center' });
    await whenInViewport(stage, true);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Replay demo')).toBeInTheDocument();
    expect(seen(region)).toEqual(view(END));
    expect(shown).toEqual([
      'Chart type: Grouped column',
      'Chart type: Line',
      'Chart type: Grouped column',
    ]);
  });

  test('measuring a dock as unstacked lets the root decide when to play', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const screen = await render(
      <section aria-label="Measured root window" style={{ height: 40, overflow: 'hidden' }}>
        <Fixture label="Measured root" docked={null} />
      </section>,
    );
    const region = island('Measured root');
    await expect.element(cursorIn(region)).toBeInTheDocument();
    expect(seen(region)).toEqual(view(END));
    expect(region.getByText('Player: still', { exact: true }).query()).not.toBeNull();
    await screen.rerender(
      <section aria-label="Measured root window" style={{ height: 40, overflow: 'hidden' }}>
        <Fixture label="Measured root" docked={false} />
      </section>,
    );
    await expect.element(control(region, 'Pause demo')).toBeInTheDocument();
    expect(seen(region)).toEqual(view(START));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(region.getByText('Player: waiting', { exact: true })).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    island('Measured root window').element().style.height = '100vh';
    const stage = region.getByRole('region', { name: 'Stage' }).element();
    expect(stage.getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(500);
        return control(region, 'Replay demo').query() !== null;
      })
      .toBe(true);
    expect(seen(region)).toEqual(view(END));
    expect(region.getByText('Docked: false', { exact: true }).query()).not.toBeNull();
  });

  test('turning docking on mid-play ends the run and the replacement controller stays done', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const screen = await render(<Fixture label="Dock switch" timing={TYPING} docked={false} />);
    const region = island('Dock switch');
    await typedUpTo(region.getByRole('textbox', { name: 'Title' }), 'R');
    expect(captionIn(region).element().textContent).toBe(
      JSON.stringify({ kind: 'type', label: 'Title', text: 'R' }),
    );
    await screen.rerender(<Fixture label="Dock switch" timing={TYPING} docked />);
    expect(seen(region)).toEqual(view(END));
    expect(captionIn(region).element().textContent).toBe('null');
    expect(control(region, 'Replay demo').query()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(seen(region)).toEqual(view(END));
    expect(captionIn(region).element().textContent).toBe('null');
    expect(region.getByText('Docked: true').query()).not.toBeNull();
  });

  test('undocking mid-play ends the run and the replacement controller stays done', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const screen = await render(<Fixture label="Undock" timing={TYPING} docked />);
    const region = island('Undock');
    await expect.element(control(region, 'Pause demo')).toBeInTheDocument();
    region.getByRole('region', { name: 'Stage' }).element().scrollIntoView({ block: 'center' });
    await typedUpTo(region.getByRole('textbox', { name: 'Title' }), 'R');
    expect(seen(region)).toEqual(view(FIRST_LETTER));
    expect(captionIn(region).element().textContent).toBe(
      JSON.stringify({ kind: 'type', label: 'Title', text: 'R' }),
    );
    await screen.rerender(<Fixture label="Undock" timing={TYPING} docked={false} />);
    expect(seen(region)).toEqual(view(END));
    expect(captionIn(region).element().textContent).toBe('null');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Replay demo')).toBeInTheDocument();
    expect(seen(region)).toEqual(view(END));
    expect(region.getByText('Docked: false', { exact: true }).query()).not.toBeNull();
  });

  test('reader input before motion tools are available preserves their change while an untouched island resets', async () => {
    holdClock();
    let motion = false;
    const list = new EventTarget();
    Object.defineProperties(list, {
      media: { value: '(prefers-reduced-motion: no-preference)' },
      matches: { get: () => motion },
    });
    const original = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      query === '(prefers-reduced-motion: no-preference)'
        ? (list as MediaQueryList)
        : original(query === COARSE_POINTER_QUERY ? 'all' : query),
    );
    const screen = await render(
      <>
        <Fixture label="Early reader" />
        <Fixture label="Untouched" />
      </>,
    );
    const reader = island('Early reader');
    await userEvent.click(reader.getByRole('button', { name: 'Line' }));
    expect(seen(reader)).toEqual(view({ ...END, chartType: 'Line' }));
    // A fresh tools request after motion is allowed still belongs to the same mounted hook.
    motion = true;
    list.dispatchEvent(new Event('change'));
    await screen.rerender(
      <>
        <Fixture label="Early reader" />
        <Fixture label="Untouched" />
      </>,
    );
    // Changing the label re-subscribes useMotionTools, without replacing the hook's mount.
    await screen.rerender(
      <>
        <Fixture label="Early reader loaded" />
        <Fixture label="Untouched loaded" />
      </>,
    );
    const loaded = island('Early reader loaded');
    await expect.element(control(loaded, 'Replay demo')).toBeVisible();
    expect(seen(loaded)).toEqual(view({ ...END, chartType: 'Line' }));
    expect(seen(island('Untouched loaded'))).toEqual(view(START));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(loaded)).toEqual(view({ ...END, chartType: 'Line' }));
  });

  test('a dock with no stage falls back to the root and warns once with the island name', async () => {
    const pointer = switchablePointer(true);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await render(
      <section aria-label="Missing stage window" style={{ height: 40, overflow: 'hidden' }}>
        <Fixture label="Missing stage" docked nullStage />
      </section>,
    );
    await expect.element(control(island('Missing stage'), 'Pause demo')).toBeInTheDocument();
    expect(seen(island('Missing stage'))).toEqual(view(START));
    island('Missing stage window').element().style.height = '400px';
    await expect.element(control(island('Missing stage'), 'Replay demo')).toBeVisible();
    expect(seen(island('Missing stage'))).toEqual(view(END));
    pointer.toFine();
    await expect.element(cursorIn(island('Missing stage'))).toBeInTheDocument();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await expect.element(control(island('Missing stage'), 'Replay demo')).toBeVisible();
    expect(warning.mock.calls).toEqual([
      ['The Missing stage demo is docked without a stage, so its root decides when it is in view.'],
    ]);
  });
});
