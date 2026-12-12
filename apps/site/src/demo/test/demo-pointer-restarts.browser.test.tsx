/**
 * Pauses across player restarts.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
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
  pressByKeyboard,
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

/** Holds a section's entrance until released, without moving the player's clock. */
function holdEntrance(): () => void {
  document.documentElement.setAttribute('data-motion-ready', '');
  const release = () => document.documentElement.removeAttribute('data-motion-ready');
  onTestFinished(release);
  return release;
}

describe('pauses across player restarts', () => {
  test('a waiting pause survives undocking and Play then runs the script once', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const release = holdEntrance();
    const screen = await render(
      <section data-reveal>
        <Fixture label="Waiting dock pause" docked />
      </section>,
    );
    const region = island('Waiting dock pause');
    await expect.element(region.getByText('Player: waiting', { exact: true })).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    await pressByKeyboard(control(region, 'Pause demo'));
    await expect.element(control(region, 'Play demo')).toBeVisible();
    await screen.rerender(
      <section data-reveal>
        <Fixture label="Waiting dock pause" docked={false} />
      </section>,
    );
    region.element().scrollIntoView({ block: 'start' });
    await whenInViewport(region.element(), true);
    await expect.element(control(region, 'Play demo')).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    release();
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Play demo')).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    expect(captionIn(region).element().textContent).toBe('null');

    await pressByKeyboard(control(region, 'Play demo'));
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(500);
        return control(region, 'Replay demo').query() !== null;
      })
      .toBe(true);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(seen(region)).toEqual(view(END));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(seen(region)).toEqual(view(END));
    expect(captionIn(region).element().textContent).toBe('null');
  });

  test('a waiting pause survives a pointer change even after the stage becomes ready', async () => {
    const pointer = switchablePointer(true);
    holdClock();
    const release = holdEntrance();
    await render(
      <section data-reveal>
        <Fixture label="Waiting pointer pause" />
      </section>,
    );
    const region = island('Waiting pointer pause');
    await expect.element(region.getByText('Player: waiting', { exact: true })).toBeVisible();
    await pressByKeyboard(control(region, 'Pause demo'));
    await expect.element(control(region, 'Play demo')).toBeVisible();
    pointer.toFine();
    await expect.element(cursorIn(region)).toBeInTheDocument();
    await expect.element(control(region, 'Play demo')).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    release();
    await whenInViewport(region.element(), true);
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Play demo')).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    expect(captionIn(region).element().textContent).toBe('null');
  });

  test('a pause mid-run uses the one play and docking shows the end state with Replay', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const screen = await render(<Fixture label="Played pause" timing={TYPING} docked={false} />);
    const region = island('Played pause');
    await typedUpTo(region.getByRole('textbox', { name: 'Title' }), 'R');
    expect(seen(region)).toEqual(view(FIRST_LETTER));
    await pressByKeyboard(control(region, 'Pause demo'));
    await expect.element(control(region, 'Play demo')).toBeVisible();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(region)).toEqual(view(FIRST_LETTER));
    await screen.rerender(<Fixture label="Played pause" timing={TYPING} docked />);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(seen(region)).toEqual(view(END));
    expect(captionIn(region).element().textContent).toBe('null');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(seen(region)).toEqual(view(END));
  });

  test('Play clears a waiting pause so undocking still autoplays when the stage is ready', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const release = holdEntrance();
    const screen = await render(
      <section data-reveal>
        <Fixture label="Cleared pause" docked />
      </section>,
    );
    const region = island('Cleared pause');
    await expect.element(region.getByText('Player: waiting', { exact: true })).toBeVisible();
    await pressByKeyboard(control(region, 'Pause demo'));
    await expect.element(control(region, 'Play demo')).toBeVisible();
    await pressByKeyboard(control(region, 'Play demo'));
    await expect.element(region.getByText('Player: waiting', { exact: true })).toBeVisible();
    await screen.rerender(
      <section data-reveal>
        <Fixture label="Cleared pause" docked={false} />
      </section>,
    );
    region.element().scrollIntoView({ block: 'start' });
    await whenInViewport(region.element(), true);
    await expect.element(control(region, 'Pause demo')).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(region.getByText('Player: waiting', { exact: true })).toBeVisible();
    expect(seen(region)).toEqual(view(START));
    release();
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(500);
        return control(region, 'Replay demo').query() !== null;
      })
      .toBe(true);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(seen(region)).toEqual(view(END));
    expect(captionIn(region).element().textContent).toBe('null');
  });
});
