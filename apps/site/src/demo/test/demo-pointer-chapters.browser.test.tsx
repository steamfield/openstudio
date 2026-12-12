/**
 * Chaptered demos, part one: chapter boundaries, seek and Play, autoplay and stage-held runs.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { gsap } from 'gsap';
import { useLayoutEffect, useRef } from 'react';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { fakeSdk } from '../../lib/analytics.test-support';
import {
  COARSE_POINTER_QUERY,
  chapter,
  click,
  type DemoCheckpoint,
  DemoControl,
  DemoPointer,
  paste,
  type,
  useDemo,
  wait,
} from '..';
import {
  browserMatches,
  control,
  cursorIn,
  END,
  FAST,
  FIRST_LETTER,
  Fixture,
  inside,
  island,
  pressByKeyboard,
  START,
  STEADY,
  seen,
  TYPING,
  typedUpTo,
  view,
  whenInViewport,
  whenUnderHalfInView,
} from './demo-pointer.test-support';
import {
  CHAPTERS,
  CHECKPOINTS,
  captureDemos,
  captured,
  connection,
  FINAL,
  MIDDLE,
  motionReady,
  status,
} from './demo-pointer-chapters.test-support';
import { holdClock, playUntil } from './landing-demo';

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

const CHAPTER_TIMING = { ...FAST, chapterHoldMs: 600 };

function capturesFor(sdk: ReturnType<typeof fakeSdk>, id: string) {
  return sdk.calls.filter(
    (call) =>
      typeof call[2] === 'object' && call[2] !== null && 'demo' in call[2] && call[2].demo === id,
  );
}

describe('chaptered demos', () => {
  test('reports each chapter boundary after exactly its hold, with no hold before chapter zero', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const timeline = gsap.globalTimeline;
    const wasPaused = timeline.paused();
    timeline.pause();
    onTestFinished(() => {
      timeline.paused(wasPaused);
    });
    const advance = async (ms: number) => {
      for (let elapsed = 0; elapsed < ms; elapsed += 1) {
        // Advance both clocks before a completed tween or hold can schedule the next step.
        vi.advanceTimersByTime(1);
        timeline.totalTime(timeline.totalTime() + 0.001);
        await vi.advanceTimersByTimeAsync(0);
      }
      await new Promise(requestAnimationFrame);
    };
    const linked = connection();
    const trace: string[] = [];
    await render(
      <Fixture
        label="Chapters"
        script={CHAPTERS}
        timing={CHAPTER_TIMING}
        autoplay={false}
        trace={trace}
        connect={linked.connect}
      />,
    );
    const region = island('Chapters');
    await motionReady(region);
    await whenInViewport(region.element(), true);
    await pressByKeyboard(control(region, 'Play demo'));
    await advance(39);
    expect(trace).toEqual(['reset']);
    await advance(1);
    expect(trace).toEqual(['reset', 'click:Grouped column']);
    expect(seen(region)).toEqual(view({ ...START, chartType: 'Grouped column' }));
    for (const index of [1, 2]) {
      const before = [...trace];
      await advance(599);
      expect(trace).toEqual(before);
      expect(linked.player.chapterIndex).toBe(index - 1);
      await advance(1);
      expect(linked.player.chapterIndex).toBe(index);
      await advance(40);
      expect(trace).toEqual([
        'reset',
        'click:Grouped column',
        'paste:Middle',
        ...(index === 2 ? ['paste:Final'] : []),
      ]);
      expect(seen(region)).toEqual(view(index === 1 ? MIDDLE : { ...FINAL, saved: '' }));
    }
    await advance(40);
    await status(region, 'done');
    expect(trace).toEqual([
      'reset',
      'click:Grouped column',
      'paste:Middle',
      'paste:Final',
      'click:png',
    ]);
    expect(seen(region)).toEqual(view(FINAL));
  });

  test('seek applies one checkpoint and redraw, then Play runs only the selected chapter without resetting', async () => {
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    const linked = connection();
    await render(
      <Fixture
        label="Seek"
        script={CHAPTERS}
        autoplay={false}
        trace={trace}
        checkpoints={checkpoints}
        connect={linked.connect}
      />,
    );
    const region = island('Seek');
    await motionReady(region);
    expect(seen(region)).toEqual(view(END));
    await userEvent.click(region.getByRole('button', { name: 'Finish the chart' }));
    await expect.element(region.getByText('Chapter: 2', { exact: true })).toBeVisible();
    await status(region, 'ready');
    expect(seen(region)).toEqual(view(MIDDLE));
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    await expect.element(region.getByText('Redraws: 1', { exact: true })).toBeVisible();
    expect(linked.player.chapters).toEqual(CHAPTERS.map(({ caption }) => ({ caption })));
    const target = region.getByRole('textbox', { name: 'Title' }).element().getBoundingClientRect();
    const cursor = cursorIn(region).element().parentElement?.getBoundingClientRect();
    expect(cursor && inside({ x: cursor.left, y: cursor.top }, target)).toBe(true);
    expect(trace).toEqual([]);
    await userEvent.click(control(region, 'Play demo'));
    await status(region, 'done');
    expect(trace).toEqual(['paste:Final', 'click:png']);
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    expect(seen(region)).toEqual(view(FINAL));
  });

  test('seek applies its checkpoint even while the island is offscreen', async () => {
    const linked = connection();
    const checkpoints: DemoCheckpoint[] = [];
    const trace: string[] = [];
    await render(
      <>
        <div style={{ height: 3000 }} />
        <Fixture
          label="Offscreen seek"
          script={CHAPTERS}
          autoplay={false}
          checkpoints={checkpoints}
          trace={trace}
          connect={linked.connect}
        />
      </>,
    );
    const region = island('Offscreen seek');
    await motionReady(region);
    expect(region.element().getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
    await linked.player.seek(2);
    await expect.poll(() => seen(region)).toEqual(view(MIDDLE));
    expect(linked.player.status).toBe('ready');
    expect(linked.player.chapterIndex).toBe(2);
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    expect(trace).toEqual([]);
    expect(window.scrollY).toBe(0);
  });

  test('seeking during play aborts without takeover and a later Play continues at the checkpoint', async () => {
    holdClock();
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    await render(
      <Fixture
        label="Interrupt seek"
        script={CHAPTERS}
        timing={CHAPTER_TIMING}
        autoplay={false}
        trace={trace}
        checkpoints={checkpoints}
      />,
    );
    const region = island('Interrupt seek');
    await motionReady(region);
    await userEvent.click(control(region, 'Play demo'));
    await expect.poll(() => trace).toEqual(['reset', 'click:Grouped column']);
    await pressByKeyboard(region.getByRole('button', { name: 'Finish the chart' }));
    await status(region, 'ready');
    expect(seen(region)).toEqual(view(MIDDLE));
    await vi.advanceTimersByTimeAsync(5000);
    expect(trace).toEqual(['reset', 'click:Grouped column']);
    await userEvent.click(control(region, 'Play demo'));
    await status(region, 'done');
    expect(trace).toEqual(['reset', 'click:Grouped column', 'paste:Final', 'click:png']);
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    expect(seen(region)).toEqual(view(FINAL));
  });

  test('autoplay false keeps a fine pointer ready until Play and still draws its cursor', async () => {
    const trace: string[] = [];
    await render(
      <>
        <Fixture label="Manual fine" autoplay={false} trace={trace} timing={STEADY} />
        <Fixture label="Time witness" />
      </>,
    );
    const region = island('Manual fine');
    await motionReady(region);
    await status(island('Time witness'), 'done');
    expect(seen(region)).toEqual(view(END));
    expect(trace).toEqual([]);
    await status(region, 'ready');
    await userEvent.click(control(region, 'Play demo'));
    await expect.element(cursorIn(region)).toBeVisible();
    await status(region, 'done');
    expect(trace).toEqual([
      'reset',
      'click:Grouped column',
      ...[...'Revenue by quarter'].map(
        (_, index) => `type:${'Revenue by quarter'.slice(0, index + 1)}`,
      ),
      'click:editor',
      'click:csv',
      'click:png',
    ]);
    expect(seen(region)).toEqual(view(END));
  });

  test('scrolling between autoplay demos keeps stage-held runs resumable without reader pause events', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const sdk = await captureDemos();
    const second = connection();
    await render(
      <>
        <Fixture id="scroll/a" label="Scroll A" timing={TYPING} />
        <div style={{ height: 3000 }} />
        <Fixture id="scroll/b" label="Scroll B" timing={TYPING} connect={second.connect} />
      </>,
    );
    const a = island('Scroll A');
    const b = island('Scroll B');
    await typedUpTo(a.getByRole('textbox', { name: 'Title' }), 'R');
    const aOffscreen = whenUnderHalfInView(a.element());
    const bVisible = whenInViewport(b.element(), true);
    b.element().scrollIntoView({ block: 'center' });
    await Promise.all([aOffscreen, bVisible]);
    await typedUpTo(b.getByRole('textbox', { name: 'Title' }), 'R');
    await pressByKeyboard(control(b, 'Pause demo'));
    const aVisible = whenInViewport(a.element(), true);
    a.element().scrollIntoView({ block: 'center' });
    await aVisible;
    await typedUpTo(a.getByRole('textbox', { name: 'Title' }), 'Re');
    const aHeld = whenUnderHalfInView(a.element());
    const bBack = whenInViewport(b.element(), true);
    b.element().scrollIntoView({ block: 'center' });
    // Resume through the hook before this scroll's observer callbacks are delivered.
    second.player.play();
    await Promise.all([aHeld, bBack]);
    await playUntil(control(b, 'Replay demo'));
    const aBack = whenInViewport(a.element(), true);
    a.element().scrollIntoView({ block: 'center' });
    await aBack;
    await playUntil(control(a, 'Replay demo'));
    expect({ a: seen(a), b: seen(b), events: capturesFor(sdk, 'scroll/a') }).toEqual({
      a: view(END),
      b: view(END),
      events: captured('scroll/a', ['play', 'done']),
    });
  });

  test('seeking the current chapter while paused clears the rendered running flag', async () => {
    holdClock();
    const linked = connection();
    function CurrentChapter() {
      const root = useRef<HTMLElement>(null);
      const player = useDemo(root, [chapter('Wait', [wait(10000)], { calls: [] })], {
        reset() {},
        showEnd() {},
        applyCheckpoint: async () => {},
      });
      useLayoutEffect(() => linked.connect(player));
      return (
        <section ref={root} aria-label="Paused current seek">
          <output aria-label="Playback">
            {JSON.stringify({
              status: player.status,
              playing: player.playing,
              chapter: player.chapterIndex,
            })}
          </output>
          <DemoPointer player={player} />
          <DemoControl player={player} />
        </section>
      );
    }
    await render(<CurrentChapter />);
    const region = island('Paused current seek');
    const playback = region.getByLabelText('Playback');
    await expect
      .element(playback)
      .toHaveTextContent(JSON.stringify({ status: 'playing', playing: true, chapter: 0 }));
    await pressByKeyboard(control(region, 'Pause demo'));
    await expect
      .element(playback)
      .toHaveTextContent(JSON.stringify({ status: 'paused', playing: true, chapter: 0 }));
    await linked.player.seek(0);
    await expect
      .element(playback)
      .toHaveTextContent(JSON.stringify({ status: 'paused', playing: false, chapter: 0 }));
  });

  test('Play on the second demo pauses a playing first demo once and leaves a paused demo paused', async () => {
    holdClock();
    const sdk = await captureDemos();
    const first = connection();
    const second = connection();
    await render(
      <>
        <Fixture
          id="guard/first"
          label="First player"
          script={[
            click({ role: 'button', name: 'Grouped column' }),
            type({ role: 'textbox', name: 'Title' }, 'Rev'),
          ]}
          timing={TYPING}
          connect={first.connect}
        />
        <Fixture
          id="guard/second"
          label="Second player"
          script={[paste({ role: 'textbox', name: 'Title' }, 'Second')]}
          autoplay={false}
          connect={second.connect}
        />
      </>,
    );
    const one = island('First player');
    const two = island('Second player');
    await typedUpTo(one.getByRole('textbox', { name: 'Title' }), 'R');
    await motionReady(two);
    await pressByKeyboard(control(two, 'Play demo'));
    await status(one, 'paused');
    await status(two, 'done');
    expect(capturesFor(sdk, 'guard/first')).toEqual(captured('guard/first', ['play', 'pause']));
    expect(seen(one)).toEqual(view(FIRST_LETTER));
    expect(seen(two)).toEqual(view({ ...START, title: 'Second', draft: 'Second' }));
    second.player.replay();
    await status(two, 'playing');
    await status(two, 'done');
    expect(first.player.status).toBe('paused');
    expect(capturesFor(sdk, 'guard/first')).toEqual(captured('guard/first', ['play', 'pause']));
    expect(seen(one)).toEqual(view(FIRST_LETTER));
    first.player.play();
    await status(one, 'done');
    expect(capturesFor(sdk, 'guard/first')).toEqual(
      captured('guard/first', ['play', 'pause', 'play', 'done']),
    );
    expect(capturesFor(sdk, 'guard/second')).toEqual(
      captured('guard/second', ['play', 'done', 'replay', 'done']),
    );
    expect(seen(one)).toEqual(
      view({ ...START, chartType: 'Grouped column', title: 'Rev', draft: 'Rev' }),
    );
    expect(seen(two)).toEqual(view({ ...START, title: 'Second', draft: 'Second' }));
  });
});
