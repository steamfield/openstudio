/**
 * Replay and Play while offscreen report chapter zero before the held run, and seeks under reduced motion.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { afterEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { chapter, type DemoCheckpoint, wait } from '..';
import {
  browserMatches,
  cursorIn,
  END,
  FAST,
  Fixture,
  inside,
  island,
  START,
  seen,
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
  motionReady,
  status,
} from './demo-pointer-chapters.test-support';

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

test.each(['replace', 'remove'] as const)(
  'a failed checkpoint resolves the previous cursor target again after the field is %s',
  async (redraw) => {
    const sdk = await captureDemos();
    const linked = connection();
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    const failure = new Error('Redraw failed');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <Fixture
        id="cursor/restore"
        label="Cursor restore"
        autoplay={false}
        script={CHAPTERS}
        connect={linked.connect}
        checkpoints={checkpoints}
        trace={trace}
        checkpointFailure={{ checkpoint: CHECKPOINTS[2], error: failure, redraw }}
      />,
    );
    const region = island('Cursor restore');
    await motionReady(region);
    await linked.player.seek(1);
    await expect.poll(() => linked.player.chapterIndex).toBe(1);
    const oldField = region.getByRole('textbox', { name: 'Title' }).element();
    await linked.player.seek(2);
    expect(oldField.isConnected).toBe(false);
    expect(linked.player.status).toBe('ready');
    expect(linked.player.chapterIndex).toBe(1);
    expect(checkpoints).toEqual([CHECKPOINTS[1], CHECKPOINTS[2]]);
    expect(trace).toEqual([]);
    expect(sdk.calls).toEqual(captured('cursor/restore', [{ seek: 1 }, 'error']));
    expect(logged.mock.calls).toEqual([
      ['The Cursor restore demo could not seek to chapter 2.', failure],
    ]);
    expect(seen(region)).toEqual({
      ...view({ ...START, chartType: 'Grouped column' }),
      ...(redraw === 'remove' ? { field: null } : {}),
    });
    if (redraw === 'replace') {
      const box = region.getByRole('textbox', { name: 'Title' }).element().getBoundingClientRect();
      const pointer = cursorIn(region).element().parentElement?.getBoundingClientRect();
      expect(pointer && inside({ x: pointer.left, y: pointer.top }, box)).toBe(true);
    } else await expect.element(cursorIn(region)).not.toBeVisible();
  },
);

test('Replay while offscreen reports chapter zero immediately, before the held run starts', async () => {
  const linked = connection();
  const trace: string[] = [];
  const checkpoints: DemoCheckpoint[] = [];
  await render(
    <>
      <Fixture
        label="Offscreen replay"
        autoplay={false}
        script={CHAPTERS}
        timing={{ ...FAST, chapterHoldMs: 0 }}
        trace={trace}
        checkpoints={checkpoints}
        connect={linked.connect}
      />
      <div style={{ height: 3000 }} />
    </>,
  );
  const region = island('Offscreen replay');
  await motionReady(region);
  await linked.player.seek(2);
  await expect.poll(() => linked.player.chapterIndex).toBe(2);
  const offscreen = whenUnderHalfInView(region.element());
  window.scrollTo(0, 3000);
  await offscreen;
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(region.element().getBoundingClientRect().bottom).toBeLessThan(0);
  linked.player.replay();
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(linked.player.chapterIndex).toBe(0);
  expect(linked.player.status).toBe('playing');
  expect(trace).toEqual(['reset']);
  expect(checkpoints).toEqual([CHECKPOINTS[2]]);
  expect(seen(region)).toEqual(view(START));
  const visible = whenInViewport(region.element(), true);
  window.scrollTo(0, 0);
  await visible;
  await status(region, 'done');
  expect(linked.player.chapterIndex).toBe(2);
  expect(trace).toEqual([
    'reset',
    'click:Grouped column',
    'paste:Middle',
    'paste:Final',
    'click:png',
  ]);
  expect(seen(region)).toEqual(view(FINAL));
});

test('under reduced motion valid seek selects a chapter without applying checkpoints or capturing events', async () => {
  browserMatches('(prefers-reduced-motion: no-preference)', false);
  const sdk = await captureDemos();
  const linked = connection();
  const trace: string[] = [];
  const checkpoints: DemoCheckpoint[] = [];
  await render(
    <Fixture
      id="reduced/seek"
      label="Reduced seek"
      script={CHAPTERS}
      connect={linked.connect}
      trace={trace}
      checkpoints={checkpoints}
    />,
  );
  const region = island('Reduced seek');
  await linked.player.seek(2);
  await expect.poll(() => linked.player.chapterIndex).toBe(2);
  expect(linked.player.status).toBe('still');
  expect(linked.player.playing).toBe(false);
  expect(linked.player.cursor).toBeNull();
  expect(checkpoints).toEqual([]);
  expect(trace).toEqual([]);
  expect(sdk.calls).toEqual([]);
  expect(seen(region)).toEqual(view(END));
});

test.each([-1, 3, 1.5])(
  'under reduced motion seek refuses index %s without changing the selected chapter',
  async (index) => {
    browserMatches('(prefers-reduced-motion: no-preference)', false);
    const linked = connection();
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    await render(
      <Fixture
        label="Reduced invalid"
        script={CHAPTERS}
        connect={linked.connect}
        trace={trace}
        checkpoints={checkpoints}
      />,
    );
    await linked.player.seek(1);
    await expect.poll(() => linked.player.chapterIndex).toBe(1);
    expect(() => linked.player.seek(index)).toThrow(RangeError);
    expect(() => linked.player.seek(index)).toThrow(
      new RangeError(`Chapter index ${index} is outside 3 chapters.`),
    );
    expect(linked.player.status).toBe('still');
    expect(linked.player.chapterIndex).toBe(1);
    expect(checkpoints).toEqual([]);
    expect(trace).toEqual([]);
    expect(seen(island('Reduced invalid'))).toEqual(view(END));
  },
);

test('Play without a seek position while offscreen reports chapter zero before its held reset run', async () => {
  const linked = connection();
  const trace: string[] = [];
  const checkpoints: DemoCheckpoint[] = [];
  const failure = new Error('Checkpoint rejected');
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const script = [
    ...CHAPTERS.slice(0, 2),
    chapter('Finish after a hold', [wait(100), ...CHAPTERS[2].steps], CHECKPOINTS[2]),
  ];
  await render(
    <>
      <Fixture
        label="Offscreen play"
        autoplay={false}
        script={script}
        timing={{ ...FAST, chapterHoldMs: 0 }}
        trace={trace}
        checkpoints={checkpoints}
        connect={linked.connect}
        checkpointFailure={{ checkpoint: CHECKPOINTS[1], error: failure }}
      />
      <div style={{ height: 3000 }} />
    </>,
  );
  const region = island('Offscreen play');
  await motionReady(region);
  await linked.player.seek(2);
  await expect.poll(() => linked.player.chapterIndex).toBe(2);
  linked.player.play();
  await linked.player.seek(1);
  expect(linked.player.status).toBe('ready');
  await expect.poll(() => linked.player.chapterIndex).toBe(2);
  expect(trace).toEqual([]);
  const offscreen = whenUnderHalfInView(region.element());
  window.scrollTo(0, 3000);
  await offscreen;
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(region.element().getBoundingClientRect().bottom).toBeLessThan(0);
  linked.player.play();
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(linked.player.chapterIndex).toBe(0);
  expect(linked.player.status).toBe('playing');
  expect(trace).toEqual(['reset']);
  expect(checkpoints).toEqual([CHECKPOINTS[2], CHECKPOINTS[1]]);
  expect(logged.mock.calls).toEqual([
    ['The Offscreen play demo could not seek to chapter 1.', failure],
  ]);
  expect(seen(region)).toEqual(view(START));
  const visible = whenInViewport(region.element(), true);
  window.scrollTo(0, 0);
  await visible;
  await status(region, 'done');
  expect(linked.player.chapterIndex).toBe(2);
  expect(trace).toEqual([
    'reset',
    'click:Grouped column',
    'paste:Middle',
    'paste:Final',
    'click:png',
  ]);
  expect(seen(region)).toEqual(view(FINAL));
});
