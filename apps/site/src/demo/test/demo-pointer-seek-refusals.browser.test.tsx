/**
 * Seek refusals and interrupted work, controller rebuilds and analytics, and reader input during a checkpoint redraw.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { click, type DemoCheckpoint, drag, dropFile, PRESSED_ATTRIBUTE, paste } from '..';
import {
  control,
  END,
  FAST,
  Fixture,
  type FixtureProps,
  island,
  START,
  STEADY,
  seen,
  view,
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

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

describe('seek refusals and interrupted work', () => {
  test.each([-1, 3, 1.5])(
    'seek refuses index %s with the index and chapter count, leaving state and status unchanged',
    async (index) => {
      const linked = connection();
      const checkpoints: DemoCheckpoint[] = [];
      const trace: string[] = [];
      await render(
        <Fixture
          label="Invalid seek"
          script={CHAPTERS}
          autoplay={false}
          connect={linked.connect}
          checkpoints={checkpoints}
          trace={trace}
        />,
      );
      const region = island('Invalid seek');
      await motionReady(region);
      const attempt = () => linked.player.seek(index);
      expect(attempt).toThrow(RangeError);
      expect(attempt).toThrow(new RangeError(`Chapter index ${index} is outside 3 chapters.`));
      expect(seen(region)).toEqual(view(END));
      expect(linked.player.status).toBe('ready');
      expect(linked.player.chapterIndex).toBe(0);
      expect(checkpoints).toEqual([]);
      expect(trace).toEqual([]);
    },
  );

  test('seek refuses a flat script as a script with zero chapters', async () => {
    const linked = connection();
    await render(<Fixture label="Flat seek" autoplay={false} connect={linked.connect} />);
    const region = island('Flat seek');
    await motionReady(region);
    const attempt = () => linked.player.seek(0);
    expect(attempt).toThrow(RangeError);
    expect(attempt).toThrow(new RangeError('Chapter index 0 is outside 0 chapters.'));
    expect(linked.player.chapters).toEqual([]);
    expect(linked.player.status).toBe('ready');
    expect(seen(region)).toEqual(view(END));
  });

  test('seek without a checkpoint handler refuses with the demo label', async () => {
    const linked = connection();
    await render(
      <Fixture
        label="No checkpoint"
        script={CHAPTERS}
        autoplay={false}
        noCheckpoint
        connect={linked.connect}
      />,
    );
    const region = island('No checkpoint');
    await motionReady(region);
    const attempt = () => linked.player.seek(1);
    expect(attempt).toThrow(TypeError);
    expect(attempt).toThrow(new TypeError('The No checkpoint demo needs applyCheckpoint to seek.'));
    expect(linked.player.status).toBe('ready');
    expect(linked.player.chapterIndex).toBe(0);
    expect(seen(region)).toEqual(view(END));
  });

  test('a failed checkpoint from the end state stays ready and a trusted click does not take over', async () => {
    const sdk = await captureDemos();
    const linked = connection();
    const failure = new Error('Checkpoint redraw failed');
    const checkpoints: DemoCheckpoint[] = [];
    const trace: string[] = [];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <Fixture
        id="checkpoint/error"
        label="Checkpoint error"
        autoplay={false}
        script={CHAPTERS}
        connect={linked.connect}
        checkpoints={checkpoints}
        trace={trace}
        checkpointFailure={{ checkpoint: CHECKPOINTS[2], error: failure }}
      />,
    );
    const region = island('Checkpoint error');
    await motionReady(region);
    await linked.player.seek(2);
    await userEvent.click(region.getByRole('button', { name: 'Grouped column' }));
    expect(linked.player.status).toBe('ready');
    expect(sdk.calls).toEqual(captured('checkpoint/error', ['error']));
    expect(logged.mock.calls).toEqual([
      ['The Checkpoint error demo could not seek to chapter 2.', failure],
    ]);
    expect(checkpoints).toEqual([CHECKPOINTS[2]]);
    expect(linked.player.chapterIndex).toBe(0);
    expect(trace).toEqual(['click:Grouped column']);
    expect(seen(region)).toEqual(view(END));
  });

  test('a throwing measured drag ends the broken script in its end state with one labeled error', async () => {
    const failure = new Error('Measurement failed');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const trace: string[] = [];
    await render(
      <Fixture
        label="Broken measurement"
        script={[
          drag(
            { role: 'textbox', name: 'Title' },
            () => {
              throw failure;
            },
            100,
          ),
        ]}
        autoplay={false}
        trace={trace}
      />,
    );
    const region = island('Broken measurement');
    await motionReady(region);
    await userEvent.click(control(region, 'Play demo'));
    await status(region, 'done');
    expect(seen(region)).toEqual(view(END));
    expect(trace).toEqual(['reset']);
    expect(logged.mock.calls).toEqual([
      ['The Broken measurement demo stopped before its end, so it shows its end state.', failure],
    ]);
  });

  test('paste and dropFile without handlers still press their targets and continue', async () => {
    const script = [
      paste({ role: 'textbox', name: 'Title' }, 'Ignored'),
      dropFile(
        { role: 'button', name: 'Grouped column' },
        { name: 'ignored.csv', type: 'text/csv' },
      ),
      click({ role: 'button', name: 'Line' }),
    ];
    const trace: string[] = [];
    await render(
      <Fixture
        label="Optional transfers"
        script={script}
        autoplay={false}
        noTransfers
        trace={trace}
        timing={{ ...STEADY, pressMs: 150 }}
      />,
    );
    const region = island('Optional transfers');
    await motionReady(region);
    const presses: string[] = [];
    const targets = [
      region.getByRole('textbox', { name: 'Title' }).element(),
      region.getByRole('button', { name: 'Grouped column' }).element(),
    ];
    const observer = new MutationObserver((records) => {
      for (const record of records)
        if (record.attributeName === PRESSED_ATTRIBUTE && record.oldValue === null)
          presses.push(record.target === targets[0] ? 'Title' : 'Grouped column');
    });
    for (const target of targets)
      observer.observe(target, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: [PRESSED_ATTRIBUTE],
      });
    onTestFinished(() => observer.disconnect());
    await userEvent.click(control(region, 'Play demo'));
    await status(region, 'done');
    expect(presses).toEqual(['Title', 'Grouped column']);
    expect(trace).toEqual(['reset', 'click:Line']);
    expect(seen(region)).toEqual(view(START));
    expect(targets.map((target) => target.hasAttribute(PRESSED_ATTRIBUTE))).toEqual([false, false]);
  });

  test('starting a run leaves another demo waiting on its entrance', async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    await render(
      <>
        <section data-reveal>
          <Fixture label="Waiting sibling" />
        </section>
        <Fixture label="Playing sibling" autoplay={false} />
      </>,
    );
    const waiting = island('Waiting sibling');
    const playing = island('Playing sibling');
    await status(waiting, 'waiting');
    await motionReady(playing);
    await userEvent.click(control(playing, 'Play demo'));
    await status(playing, 'done');
    await status(waiting, 'waiting');
    expect(seen(waiting)).toEqual(view(START));
    expect(seen(playing)).toEqual(view(END));
  });

  test('the latest seek wins when checkpoint redraws resolve in the opposite order', async () => {
    const linked = connection();
    const checkpoints: DemoCheckpoint[] = [];
    const pending = new Map<DemoCheckpoint, () => void>();
    const trace: string[] = [];
    await render(
      <Fixture
        label="Racing seeks"
        script={CHAPTERS}
        autoplay={false}
        connect={linked.connect}
        checkpoints={checkpoints}
        trace={trace}
        checkpointWait={(checkpoint) => new Promise((resolve) => pending.set(checkpoint, resolve))}
      />,
    );
    const region = island('Racing seeks');
    await motionReady(region);
    const earlier = linked.player.seek(1);
    const later = linked.player.seek(2);
    pending.get(CHECKPOINTS[2])?.();
    await later;
    await expect.element(region.getByText('Chapter: 2', { exact: true })).toBeVisible();
    pending.get(CHECKPOINTS[1])?.();
    await earlier;
    await status(region, 'ready');
    expect(linked.player.chapterIndex).toBe(2);
    expect(checkpoints).toEqual([CHECKPOINTS[1], CHECKPOINTS[2]]);
    expect(seen(region)).toEqual(view(MIDDLE));
    await userEvent.click(control(region, 'Play demo'));
    await status(region, 'done');
    expect(trace).toEqual(['paste:Final', 'click:png']);
    expect(seen(region)).toEqual(view(FINAL));
  });
});

describe('controller rebuilds and analytics', () => {
  test('undocking after seeking restores the end state and drops the chapter position', async () => {
    const linked = connection();
    const trace: string[] = [];
    const fixture: FixtureProps = {
      label: 'Rebuilt seek',
      script: CHAPTERS,
      timing: { ...FAST, chapterHoldMs: 0 },
      autoplay: false,
      connect: linked.connect,
      trace,
    };
    const screen = await render(<Fixture {...fixture} docked />);
    const region = island('Rebuilt seek');
    await motionReady(region);
    await linked.player.seek(2);
    await expect.poll(() => seen(region)).toEqual(view(MIDDLE));
    await expect.element(region.getByText('Chapter: 2', { exact: true })).toBeVisible();
    await screen.rerender(<Fixture {...fixture} docked={false} />);
    await status(region, 'ready');
    await expect.poll(() => linked.player.chapterIndex).toBe(0);
    expect(seen(region)).toEqual(view(END));
    await userEvent.click(control(region, 'Play demo'));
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
});

test('reader input during a checkpoint redraw takes over and drops its pending seek result', async () => {
  const linked = connection();
  const checkpoints: DemoCheckpoint[] = [];
  const trace: string[] = [];
  let finish: (() => void) | undefined;
  await render(
    <Fixture
      label="Take over seek"
      script={CHAPTERS}
      timing={{ ...FAST, chapterHoldMs: 0 }}
      autoplay={false}
      checkpoints={checkpoints}
      trace={trace}
      connect={linked.connect}
      checkpointWait={() =>
        new Promise((resolve) => {
          finish = resolve;
        })
      }
    />,
  );
  const region = island('Take over seek');
  await motionReady(region);
  const pending = linked.player.seek(2);
  await expect.poll(() => seen(region)).toEqual(view(MIDDLE));
  await userEvent.fill(region.getByRole('textbox', { name: 'Title' }), 'My title');
  await userEvent.keyboard('{Enter}');
  await status(region, 'done');
  finish?.();
  await pending;
  expect(linked.player.chapterIndex).toBe(0);
  expect(checkpoints).toEqual([CHECKPOINTS[2]]);
  expect(trace).toEqual([]);
  expect(seen(region)).toEqual(view({ ...MIDDLE, title: 'My title', draft: 'My title' }));
  await userEvent.click(control(region, 'Replay demo'));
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
