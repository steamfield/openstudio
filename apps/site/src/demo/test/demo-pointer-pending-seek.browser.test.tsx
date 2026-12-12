/**
 * The pending seek lifecycle.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { chapter, type DemoCheckpoint, paste, wait } from '..';
import {
  control,
  END,
  FAST,
  Fixture,
  type FixtureProps,
  island,
  pressByKeyboard,
  START,
  seen,
  view,
  whenInViewport,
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
import { holdClock } from './landing-demo';

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

function heldCheckpoint() {
  let finish: (() => void) | undefined;
  return {
    wait: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    release: () => {
      if (!finish) throw new Error('No checkpoint is pending');
      finish();
    },
  };
}

describe('pending seek lifecycle', () => {
  test('a waiting autoplay island brought into view during seek stays paused until checkpoint completion', async () => {
    const linked = connection();
    const held = heldCheckpoint();
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    await render(
      <>
        <div style={{ height: 3000 }} />
        <Fixture
          label="Waiting seek"
          script={CHAPTERS}
          trace={trace}
          checkpoints={checkpoints}
          checkpointWait={held.wait}
          connect={linked.connect}
        />
      </>,
    );
    const region = island('Waiting seek');
    await status(region, 'waiting');
    const pending = linked.player.seek(2);
    expect(linked.player.status).toBe('paused');
    expect(linked.player.playing).toBe(false);
    const visible = whenInViewport(region.element(), true);
    region.element().scrollIntoView({ block: 'center' });
    await visible;
    await new Promise(requestAnimationFrame);
    expect(trace).toEqual(['reset']);
    expect(seen(region)).toEqual(view(MIDDLE));
    expect(linked.player.status).toBe('paused');
    expect(linked.player.chapterIndex).toBe(0);
    held.release();
    await pending;
    await expect.poll(() => linked.player.chapterIndex).toBe(2);
    await status(region, 'paused');
    expect(linked.player.chapterIndex).toBe(2);
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    expect(trace).toEqual(['reset']);
    expect(seen(region)).toEqual(view(MIDDLE));
    linked.player.play();
    await status(region, 'done');
    expect(trace).toEqual(['reset', 'paste:Final', 'click:png']);
    expect(seen(region)).toEqual(view(FINAL));
  });

  test('a refused seek while waiting preserves autoplay when its stage comes into view', async () => {
    const linked = connection();
    const failure = new Error('Checkpoint refused');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <>
        <div style={{ height: 3000 }} />
        <Fixture
          label="Waiting refused seek"
          script={CHAPTERS}
          timing={{ ...FAST, chapterHoldMs: 0 }}
          connect={linked.connect}
          checkpointFailure={{ checkpoint: CHECKPOINTS[1], error: failure }}
        />
      </>,
    );
    const region = island('Waiting refused seek');
    await status(region, 'waiting');
    await linked.player.seek(1);
    await status(region, 'waiting');
    expect({
      status: linked.player.status,
      playing: linked.player.playing,
      chapter: linked.player.chapterIndex,
      state: seen(region),
      errors: logged.mock.calls,
    }).toEqual({
      status: 'waiting',
      playing: false,
      chapter: 0,
      state: view(START),
      errors: [['The Waiting refused seek demo could not seek to chapter 1.', failure]],
    });
    const visible = whenInViewport(region.element(), true);
    region.element().scrollIntoView({ block: 'center' });
    await visible;
    await status(region, 'done');
    expect(seen(region)).toEqual(view(FINAL));
  });

  test('a refused seek from an autoplay live run pauses and Play can reset and run again', async () => {
    holdClock();
    const linked = connection();
    const trace: string[] = [];
    const failure = new Error('Checkpoint refused');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <Fixture
        label="Autoplay refused seek"
        script={CHAPTERS}
        timing={{ ...FAST, chapterHoldMs: 0, pressMs: 1000 }}
        trace={trace}
        connect={linked.connect}
        checkpointFailure={{ checkpoint: CHECKPOINTS[1], error: failure }}
      />,
    );
    const region = island('Autoplay refused seek');
    await status(region, 'playing');
    await linked.player.seek(1);
    await status(region, 'paused');
    expect(seen(region)).toEqual(view(START));
    linked.player.play();
    await status(region, 'done');
    expect({ state: seen(region), trace, errors: logged.mock.calls }).toEqual({
      state: view(FINAL),
      trace: ['reset', 'reset', 'click:Grouped column', 'paste:Middle', 'paste:Final', 'click:png'],
      errors: [['The Autoplay refused seek demo could not seek to chapter 1.', failure]],
    });
  });

  test('a refused seek from a completed autoplay demo keeps Replay and its end state', async () => {
    const linked = connection();
    const failure = new Error('Checkpoint refused');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <Fixture
        label="Completed refused seek"
        script={CHAPTERS}
        timing={{ ...FAST, chapterHoldMs: 0 }}
        connect={linked.connect}
        checkpointFailure={{ checkpoint: CHECKPOINTS[1], error: failure }}
      />,
    );
    const region = island('Completed refused seek');
    await status(region, 'done');
    await linked.player.seek(1);
    await expect.element(control(region, 'Replay demo')).toBeVisible();
    expect({
      status: linked.player.status,
      chapter: linked.player.chapterIndex,
      state: seen(region),
      errors: logged.mock.calls,
    }).toEqual({
      status: 'done',
      chapter: 2,
      state: view(FINAL),
      errors: [['The Completed refused seek demo could not seek to chapter 1.', failure]],
    });
    await pressByKeyboard(control(region, 'Replay demo'));
    await status(region, 'done');
    expect(seen(region)).toEqual(view(FINAL));
  });

  test('a seek from playing is ready while its checkpoint is pending and another demo starts without pausing it', async () => {
    const sdk = await captureDemos();
    const linked = connection();
    const held = heldCheckpoint();
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    await render(
      <>
        <Fixture
          id="pending/first"
          label="Pending first"
          script={[chapter('Wait', [wait(10000)], CHECKPOINTS[0]), ...CHAPTERS.slice(1)]}
          autoplay={false}
          trace={trace}
          checkpoints={checkpoints}
          checkpointWait={held.wait}
          connect={linked.connect}
        />
        <Fixture
          label="Pending sibling"
          autoplay={false}
          script={[paste({ role: 'textbox', name: 'Title' }, 'Sibling')]}
        />
      </>,
    );
    const region = island('Pending first');
    await motionReady(region);
    linked.player.play();
    await status(region, 'playing');
    const pending = linked.player.seek(2);
    expect(linked.player.status).toBe('ready');
    expect(linked.player.playing).toBe(false);
    await userEvent.click(control(island('Pending sibling'), 'Play demo'));
    await status(island('Pending sibling'), 'done');
    expect(sdk.calls).toEqual(captured('pending/first', ['play']));
    expect(trace).toEqual(['reset']);
    expect(seen(region)).toEqual(view(MIDDLE));
    held.release();
    await pending;
    await expect.poll(() => linked.player.chapterIndex).toBe(2);
    await status(region, 'ready');
    expect(linked.player.chapterIndex).toBe(2);
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    expect(sdk.calls).toEqual(captured('pending/first', ['play', { seek: 2 }]));
    expect(trace).toEqual(['reset']);
    expect(seen(region)).toEqual(view(MIDDLE));
  });

  test('Replay during a pending seek runs chapter zero and drops the late checkpoint completion', async () => {
    const linked = connection();
    const held = heldCheckpoint();
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    await render(
      <Fixture
        label="Replay pending"
        script={CHAPTERS}
        timing={{ ...FAST, chapterHoldMs: 0 }}
        autoplay={false}
        trace={trace}
        checkpoints={checkpoints}
        checkpointWait={held.wait}
        connect={linked.connect}
      />,
    );
    const region = island('Replay pending');
    await motionReady(region);
    const pending = linked.player.seek(1);
    await expect.poll(() => seen(region)).toEqual(view({ ...START, chartType: 'Grouped column' }));
    expect(linked.player.status).toBe('ready');
    expect(linked.player.playing).toBe(false);
    linked.player.replay();
    await status(region, 'done');
    held.release();
    await pending;
    await new Promise(requestAnimationFrame);
    expect(linked.player.status).toBe('done');
    expect(linked.player.chapterIndex).toBe(2);
    expect(checkpoints).toEqual([CHECKPOINTS[1]]);
    expect(trace).toEqual([
      'reset',
      'click:Grouped column',
      'paste:Middle',
      'paste:Final',
      'click:png',
    ]);
    expect(seen(region)).toEqual(view(FINAL));
  });

  test('undocking disposes a pending seek and its late completion cannot change the rebuilt hook', async () => {
    const sdk = await captureDemos();
    const linked = connection();
    const held = heldCheckpoint();
    const trace: string[] = [];
    const checkpoints: DemoCheckpoint[] = [];
    const fixture: FixtureProps = {
      id: 'pending/dispose',
      label: 'Dispose pending',
      script: CHAPTERS,
      timing: { ...FAST, chapterHoldMs: 0 },
      autoplay: false,
      trace,
      checkpoints,
      checkpointWait: held.wait,
      connect: linked.connect,
    };
    const screen = await render(<Fixture {...fixture} docked />);
    const region = island('Dispose pending');
    await motionReady(region);
    const pending = linked.player.seek(2);
    await expect.poll(() => seen(region)).toEqual(view(MIDDLE));
    expect(linked.player.status).toBe('ready');
    await screen.rerender(<Fixture {...fixture} docked={false} />);
    await expect.poll(() => seen(region)).toEqual(view(END));
    held.release();
    await pending;
    await new Promise(requestAnimationFrame);
    expect(linked.player.status).toBe('ready');
    expect(linked.player.chapterIndex).toBe(0);
    expect(trace).toEqual([]);
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    expect(sdk.calls).toEqual([]);
    linked.player.play();
    await status(region, 'done');
    expect(trace).toEqual([
      'reset',
      'click:Grouped column',
      'paste:Middle',
      'paste:Final',
      'click:png',
    ]);
    expect(seen(region)).toEqual(view(FINAL));
    expect(sdk.calls).toEqual(captured('pending/dispose', ['play', 'done']));
  });
});
