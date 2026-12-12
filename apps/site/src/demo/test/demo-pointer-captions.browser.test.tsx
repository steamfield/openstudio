/**
 * Touch playback and step captions: the tall docked island, drag frame times and the caption lifecycle.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, click, type DemoCaption, drag, type, wait } from '..';
import { createDemoController } from '../player/controller';
import { silentCursor } from '../player/cursor';
import { compileScript, move } from '../player/script';
import {
  browserMatches,
  captionIn,
  control,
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
  TYPING,
  typedUpTo,
  view,
} from './demo-pointer.test-support';
import { advanceTimersAndFrame } from './demo-pointer-chapters.test-support';
import { holdClock, playUntil } from './landing-demo';

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

/** Waits for a browser render without moving the player's held clock. */
async function renderedWhen(condition: () => boolean): Promise<void> {
  const deadline = performance.now() + 5_000;
  while (!condition()) {
    if (performance.now() > deadline) throw new Error('The expected render never arrived.');
    await new Promise(requestAnimationFrame);
  }
}

/** Collects the hook's public caption changes, including the initial empty caption. */
function captions() {
  const shown: (DemoCaption | null)[] = [];
  return {
    shown,
    record: (caption: DemoCaption | null) => {
      shown.push(caption);
    },
  };
}

describe('touch playback and captions', () => {
  test('a tall docked island starts and resumes only with 85 percent of the viewport covered', async () => {
    const { innerWidth, innerHeight } = window;
    await page.viewport(375, 667);
    onTestFinished(() => page.viewport(innerWidth, innerHeight));
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <Fixture label="Whole island" docked wholeIsland timing={TYPING} />
      </div>,
    );
    const region = island('Whole island');
    const position = (share: number) =>
      window.scrollTo({
        top:
          window.scrollY +
          region.element().getBoundingClientRect().top -
          window.innerHeight * (1 - share),
        behavior: 'instant',
      });
    await expect.element(control(region, 'Pause demo')).toBeInTheDocument();
    position(0.84);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(region)).toEqual(view(START));
    expect(region.getByText('Player: waiting', { exact: true }).query()).not.toBeNull();
    expect(control(region, 'Replay demo').query()).toBeNull();
    position(0.86);
    await typedUpTo(region.getByRole('textbox', { name: 'Title' }), 'R');
    position(0.84);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(seen(region)).toEqual(view(FIRST_LETTER));
    await vi.advanceTimersByTimeAsync(10_000);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(seen(region)).toEqual(view(FIRST_LETTER));
    position(0.86);
    await playUntil(control(region, 'Replay demo'));
    expect(seen(region)).toEqual(view(END));
  });

  test('a drag with fractional frame times lands at its full duration', async () => {
    holdClock();
    await render(
      <Fixture
        label="Timed drag"
        drawPointer={false}
        script={[drag({ role: 'textbox', name: 'Title' }, { x: 90, y: 18 }, 101)]}
        trace={[]}
        timing={{ moveMs: 1000, pressMs: 200 }}
      />,
    );
    const region = island('Timed drag');
    await renderedWhen(() => region.getByText('Player: playing').query() !== null);
    await vi.advanceTimersByTimeAsync(0);
    // Travel takes 1000 ms and press-down 100 ms. At 100 ms of a 101 ms
    // drag, only its first two frames have landed; the final frame is still due.
    await advanceTimersAndFrame(1200);
    expect(seen(region)).toEqual(view({ ...START, saved: '69.99999999999999,13.999999999999998' }));
    await advanceTimersAndFrame(1);
    expect(seen(region)).toEqual(view({ ...START, saved: '90,18' }));
  });

  test('reports every fixture caption in order, keeps it through waits, and clears it at the end', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const recorded = captions();
    const script = [
      ...SCRIPT,
      wait(300),
      move({ role: 'button', name: 'Line' }),
      drag({ role: 'textbox', name: 'Title' }, { x: 12, y: 0 }, 100),
    ];
    await render(<Fixture label="Captioned" script={script} onCaption={recorded.record} />);
    const region = island('Captioned');
    await renderedWhen(() => region.getByText('Player: playing').query() !== null);
    // Render each report before advancing to the next one, including each typed character.
    const deadline = performance.now() + 5_000;
    while (control(region, 'Replay demo').query() === null) {
      if (performance.now() > deadline) throw new Error('The captioned demo did not finish.');
      await vi.advanceTimersByTimeAsync(5);
      await new Promise(requestAnimationFrame);
    }
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(recorded.shown).toEqual([
      null,
      { kind: 'press', label: 'Grouped column' },
      { kind: 'type', label: 'Title', text: '' },
      ...[...END.title].map((_, index) => ({
        kind: 'type',
        label: 'Title',
        text: END.title.slice(0, index + 1),
      })),
      { kind: 'press', label: 'Open the editor' },
      { kind: 'press', label: 'Download CSV' },
      { kind: 'press', label: 'Download PNG' },
      { kind: 'drag', label: 'Title' },
      null,
    ]);
    expect(captionIn(region).element().textContent).toBe('null');
    expect(seen(region)).toEqual(view(END));
  });

  test('a step caption replaces the accessible name while an empty caption uses it', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    const recorded = captions();
    await render(
      <Fixture
        label="Overrides"
        onCaption={recorded.record}
        script={[
          click({ role: 'button', name: 'Grouped column' }, { caption: 'Change chart' }),
          click({ role: 'button', name: 'Line' }, { caption: '' }),
        ]}
        timing={STEADY}
      />,
    );
    await expect.element(control(island('Overrides'), 'Replay demo')).toBeVisible();
    expect(recorded.shown).toEqual([
      null,
      { kind: 'press', label: 'Change chart' },
      { kind: 'press', label: 'Line' },
      null,
    ]);
  });

  test('taking over mid-type clears the caption and no later character replaces it', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Fixture label="Caption takeover" timing={TYPING} />);
    const region = island('Caption takeover');
    await typedUpTo(region.getByRole('textbox', { name: 'Title' }), 'R');
    expect(captionIn(region).element().textContent).toBe(
      JSON.stringify({ kind: 'type', label: 'Title', text: 'R' }),
    );
    await pressByKeyboard(region.getByRole('button', { name: 'Line' }));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(captionIn(region)).toHaveTextContent('null');
    expect(seen(region)).toEqual(view({ ...FIRST_LETTER, chartType: 'Line' }));
  });

  test('a step still travelling when the reader takes over reports no caption afterwards', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const recorded = captions();
    await render(
      <Fixture
        label="Travelling"
        onCaption={recorded.record}
        timing={{ moveMs: 1000, pressMs: 200 }}
      />,
    );
    const region = island('Travelling');
    await renderedWhen(() => region.getByText('Player: playing').query() !== null);
    await pressByKeyboard(region.getByRole('button', { name: 'Line' }));
    await vi.advanceTimersByTimeAsync(10_000);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(captionIn(region).element().textContent).toBe('null');
    expect(recorded.shown).toEqual([null]);
    expect(seen(region)).toEqual(view(START));
    await expect.element(control(region, 'Replay demo')).toBeVisible();
  });

  test('a failed run clears its caption and shows the complete end state', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    const recorded = captions();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <Fixture
        label="Caption failure"
        script={MISNAMED}
        onCaption={recorded.record}
        timing={STEADY}
      />,
    );
    const region = island('Caption failure');
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(recorded.shown).toEqual([null, { kind: 'press', label: 'Grouped column' }, null]);
    expect(error.mock.calls.map(([message, cause]) => [message, String(cause)])).toEqual([
      [
        'The Caption failure demo stopped before its end, so it shows its end state.',
        'DemoTargetError: The demo script points at button "Stacked area", but the island has no such control. Rename the step\'s target to match the control\'s role and accessible name.',
      ],
    ]);
    expect(seen(region)).toEqual(view(END));
  });

  test('Replay clears a current caption before the next run and dispose clears it again', async () => {
    holdClock();
    await render(
      <section aria-label="Controller">
        <button type="button">Press</button>
      </section>,
    );
    let started = false;
    const root = island('Controller').element();
    if (!(root instanceof HTMLElement)) throw new Error('The controller island must be HTML.');
    const recorded = captions();
    const reported = recorded.shown;
    const controller = createDemoController({
      root,
      watched: root,
      timeline: compileScript([click({ role: 'button', name: 'Press' }), wait(10_000)], {
        moveMs: 100,
        pressMs: 100,
      }),
      handlers: () => ({ reset() {}, showEnd() {} }),
      makeCursor: silentCursor,
      label: 'Controller',
      played: false,
      onPlayed() {},
      onStatus: (status) => {
        started = status === 'playing';
      },
      onCaption: recorded.record,
    });
    onTestFinished(() => controller.dispose());
    await renderedWhen(() => started);
    await vi.advanceTimersByTimeAsync(100);
    expect(reported).toEqual([{ kind: 'press', label: 'Press' }]);
    controller.replay();
    expect(reported).toEqual([{ kind: 'press', label: 'Press' }, null]);
    await vi.advanceTimersByTimeAsync(100);
    expect(reported).toEqual([
      { kind: 'press', label: 'Press' },
      null,
      { kind: 'press', label: 'Press' },
    ]);
    controller.dispose();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reported).toEqual([
      { kind: 'press', label: 'Press' },
      null,
      { kind: 'press', label: 'Press' },
      null,
    ]);
  });

  test('a caption from a type handler that replaced its run is dropped', async () => {
    holdClock();
    await render(
      <section aria-label="Replaced">
        <label>
          Title
          <input />
        </label>
      </section>,
    );
    const root = island('Replaced').element();
    if (!(root instanceof HTMLElement)) throw new Error('The replaced island must be HTML.');
    const recorded = captions();
    let replace = true;
    let started = false;
    const controller = createDemoController({
      root,
      watched: root,
      timeline: compileScript([type({ role: 'textbox', name: 'Title' }, 'A')], {
        moveMs: 100,
        perCharacterMs: 100,
      }),
      handlers: () => ({
        reset() {},
        showEnd() {},
        type() {
          if (replace) {
            replace = false;
            controller.replay();
          }
        },
      }),
      makeCursor: silentCursor,
      label: 'Replaced',
      played: false,
      onPlayed() {},
      onStatus: (status) => {
        started = status === 'playing';
      },
      onCaption: recorded.record,
    });
    onTestFinished(() => controller.dispose());
    await renderedWhen(() => started);
    await vi.advanceTimersByTimeAsync(200);
    expect(recorded.shown).toEqual([{ kind: 'type', label: 'Title', text: '' }, null]);
    await vi.advanceTimersByTimeAsync(200);
    expect(recorded.shown).toEqual([
      { kind: 'type', label: 'Title', text: '' },
      null,
      { kind: 'type', label: 'Title', text: '' },
      { kind: 'type', label: 'Title', text: 'A' },
      null,
    ]);
  });

  test('an unnamed target still plays without reporting a caption', async () => {
    holdClock();
    let clicked = false;
    await render(
      <section aria-label="Unnamed">
        <button
          type="button"
          onClick={() => {
            clicked = true;
          }}
        />
      </section>,
    );
    const root = island('Unnamed').element();
    if (!(root instanceof HTMLElement)) throw new Error('The unnamed island must be HTML.');
    const recorded = captions();
    const reported = recorded.shown;
    let status = '';
    const controller = createDemoController({
      root,
      watched: root,
      timeline: compileScript([click({ role: 'button', name: '' })], FAST),
      handlers: () => ({ reset() {}, showEnd() {} }),
      makeCursor: silentCursor,
      label: 'Unnamed',
      played: false,
      onPlayed() {},
      onStatus: (next) => {
        status = next;
      },
      onCaption: recorded.record,
    });
    onTestFinished(() => controller.dispose());
    await renderedWhen(() => status === 'playing');
    await vi.advanceTimersByTimeAsync(40);
    expect({ status, reported, clicked }).toEqual({
      status: 'done',
      reported: [null],
      clicked: true,
    });
  });

  test('a player without a mounted pointer still plays on the silent clock', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const error = vi.spyOn(console, 'error');
    await render(<Fixture label="No pointer" drawPointer={false} timing={TYPING} />);
    const region = island('No pointer');
    await typedUpTo(region.getByRole('textbox', { name: 'Title' }), 'R');
    expect(seen(region)).toEqual(view(FIRST_LETTER));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect(seen(region)).toEqual(view(END));
    expect(error.mock.calls).toEqual([]);
  });
});
