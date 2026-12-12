/**
 * Chaptered demos, part two: paste, dropped files, measured drags and the onEvent record.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { loadMotionTools } from '../../scripts/motion/register';
import {
  chapter,
  type DemoCheckpoint,
  type DemoFile,
  drag,
  dropFile,
  PRESSED_ATTRIBUTE,
  paste,
  wait,
} from '..';
import { gsapCursor } from '../player/cursor';
import {
  control,
  cursorIn,
  END,
  FAST,
  Fixture,
  type FixtureProps,
  inside,
  island,
  pressByKeyboard,
  START,
  STEADY,
  seen,
  view,
} from './demo-pointer.test-support';
import {
  advanceTimersAndFrame,
  CHECKPOINTS,
  captureDemos,
  captured,
  connection,
  motionReady,
  status,
} from './demo-pointer-chapters.test-support';
import { holdClock } from './landing-demo';

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

function watchTransferEvents() {
  const events: string[] = [];
  const names = ['paste', 'copy', 'cut', 'drop', 'dragenter', 'dragover', 'click'];
  const record = (event: Event) => events.push(event.type);
  for (const name of names) window.addEventListener(name, record, { capture: true });
  onTestFinished(() => {
    for (const name of names) window.removeEventListener(name, record, { capture: true });
  });
  return events;
}

describe('chaptered demos', () => {
  test('paste presses the reached target once with the full text and dispatches no paste or click event', async () => {
    const linked = connection();
    const transfers: NonNullable<FixtureProps['transfers']> = [];
    const trace: string[] = [];
    await render(
      <Fixture
        label="Paste"
        connect={linked.connect}
        autoplay={false}
        script={[paste({ role: 'textbox', name: 'Title' }, 'Pasted whole')]}
        timing={STEADY}
        transfers={transfers}
        trace={trace}
      />,
    );
    const region = island('Paste');
    await motionReady(region);
    const input = region.getByRole('textbox', { name: 'Title' }).element();
    const events = watchTransferEvents();
    linked.player.play();
    await status(region, 'done');
    expect(transfers).toEqual([
      { kind: 'paste', payload: 'Pasted whole', pressed: true, arrived: true },
    ]);
    expect(events).toEqual([]);
    expect(trace).toEqual(['reset', 'paste:Pasted whole']);
    expect(seen(region)).toEqual(view({ ...START, title: 'Pasted whole', draft: 'Pasted whole' }));
    expect(input.hasAttribute(PRESSED_ATTRIBUTE)).toBe(false);
  });

  const droppedFile: DemoFile = {
    name: 'data.csv',
    type: 'text/csv',
    text: 'x,y\n1,2',
    rows: [{ x: 1, y: 2 }],
  };
  /** A paused island whose script drops `droppedFile` on the Title field. */
  function dropFixture(drawPointer: boolean) {
    const transfers: NonNullable<FixtureProps['transfers']> = [];
    const trace: string[] = [];
    const linked = connection();
    const fixture: FixtureProps = {
      label: 'File',
      autoplay: false,
      script: [dropFile({ role: 'textbox', name: 'Title' }, droppedFile)],
      timing: { ...STEADY, moveMs: 400 },
      transfers,
      trace,
      connect: linked.connect,
      drawPointer,
    };
    return { fixture, transfers, trace, linked };
  }

  test('the cursor carries a file in from outside the island with its name showing', async () => {
    holdClock();
    const { fixture, linked } = dropFixture(true);
    await render(<Fixture {...fixture} />);
    const region = island('File');
    await motionReady(region);
    const tools = await loadMotionTools();
    const cursor = linked.player.cursorRef.current;
    if (!tools || !cursor) throw new Error('The fine pointer did not mount');
    const carrier = gsapCursor(cursor, region.element() as HTMLElement, tools);
    await expect
      .element(region.getByText(droppedFile.name, { exact: true }))
      .not.toBeInTheDocument();
    carrier.carry(droppedFile);
    expect({
      x: tools.gsap.getProperty(cursor, 'x'),
      y: tools.gsap.getProperty(cursor, 'y'),
    }).toEqual({ x: -40, y: (region.element() as HTMLElement).clientHeight * 0.5 });
    await expect.element(region.getByText(droppedFile.name, { exact: true })).toBeVisible();
  });

  test('dropFile with a pointer drops the file once and dispatches no DOM events', async () => {
    holdClock();
    const { fixture, transfers, trace, linked } = dropFixture(true);
    await render(<Fixture {...fixture} />);
    const region = island('File');
    await motionReady(region);
    const events = watchTransferEvents();
    linked.player.play();
    await expect.element(region.getByText(droppedFile.name, { exact: true })).toBeVisible();
    await status(region, 'done');
    expect(seen(region)).toEqual(view({ ...START, saved: droppedFile.name }));
    expect(transfers).toEqual([
      { kind: 'drop', payload: droppedFile, pressed: true, arrived: true },
    ]);
    expect(trace).toEqual(['reset', `drop:${JSON.stringify(droppedFile)}`]);
    expect(events).toEqual([]);
  });

  test('dropFile without a pointer forwards the same payload, unarrived, with no DOM events', async () => {
    holdClock();
    const { fixture, transfers, trace, linked } = dropFixture(false);
    await render(<Fixture {...fixture} />);
    const region = island('File');
    await expect.element(control(region, 'Play demo')).toBeVisible();
    expect(cursorIn(region).query()).toBeNull();
    const events = watchTransferEvents();
    linked.player.play();
    await status(region, 'done');
    expect(seen(region)).toEqual(view({ ...START, saved: droppedFile.name }));
    expect(transfers).toEqual([
      { kind: 'drop', payload: droppedFile, pressed: true, arrived: false },
    ]);
    expect(trace).toEqual(['reset', `drop:${JSON.stringify(droppedFile)}`]);
    expect(events).toEqual([]);
  });

  test('measured drag resolves its offset after travel once and Pause holds the cursor and every drag frame', async () => {
    holdClock();
    const linked = connection();
    const trace: string[] = [];
    const measurements: { target: string | null; arrived: boolean; pressed: boolean }[] = [];
    const script = [
      drag(
        { role: 'textbox', name: 'Title' },
        (element) => {
          const cursor = cursorIn(island('Measured'))
            .element()
            .parentElement?.getBoundingClientRect();
          measurements.push({
            target: element.getAttribute('value'),
            arrived: cursor
              ? inside({ x: cursor.left, y: cursor.top }, element.getBoundingClientRect())
              : false,
            pressed: element.hasAttribute(PRESSED_ATTRIBUTE),
          });
          return { x: element.getBoundingClientRect().width, y: 20 };
        },
        100,
      ),
    ];
    await render(
      <Fixture
        label="Measured"
        autoplay={false}
        script={script}
        trace={trace}
        timing={FAST}
        connect={linked.connect}
      />,
    );
    const region = island('Measured');
    await motionReady(region);
    const width = region
      .getByRole('textbox', { name: 'Title' })
      .element()
      .getBoundingClientRect().width;
    linked.player.play();
    const deadline = performance.now() + 5000;
    while (!trace.some((entry) => entry.startsWith('drag:'))) {
      if (performance.now() > deadline) throw new Error('The first drag frame never arrived');
      await advanceTimersAndFrame(5);
    }
    linked.player.pause();
    await status(region, 'paused');
    const before = seen(region);
    const frames = [...trace];
    expect(frames).toEqual(['reset', `drag:${width * (2 / 9)},${20 * (2 / 9)},false`]);
    const cursor = cursorIn(region).element().parentElement?.getBoundingClientRect();
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen(region)).toEqual(before);
    expect(trace).toEqual(frames);
    expect(cursorIn(region).element().parentElement?.getBoundingClientRect().toJSON()).toEqual(
      cursor?.toJSON(),
    );
    expect(measurements).toEqual([{ target: START.draft, arrived: true, pressed: false }]);
    await userEvent.click(control(region, 'Play demo'));
    await status(region, 'done');
    expect(seen(region)).toEqual(view({ ...START, saved: `${width},20` }));
    expect(trace).toEqual([
      'reset',
      ...Array.from({ length: 3 }, (_, index) => {
        const t = (index + 1) / 3;
        const share = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        return `drag:${width * share},${20 * share},${index === 2}`;
      }),
    ]);
    expect(measurements).toEqual([{ target: START.draft, arrived: true, pressed: false }]);
  });

  test('onEvent records play, pause, resume, seek, takeover, replay, done and error through the hook', async () => {
    holdClock();
    const sdk = await captureDemos();
    const linked = connection();
    const checkpoints: DemoCheckpoint[] = [];
    const trace: string[] = [];
    let broken = false;
    const failure = new Error('Broken paste');
    const script = [
      chapter(
        'Events chapter',
        [wait(300), paste({ role: 'textbox', name: 'Title' }, 'Events title')],
        CHECKPOINTS[0],
      ),
    ];
    await render(
      <Fixture
        id="events/fixture"
        label="Events"
        autoplay={false}
        script={script}
        connect={linked.connect}
        checkpoints={checkpoints}
        trace={trace}
        pasteFailure={() => (broken ? failure : undefined)}
      />,
    );
    const region = island('Events');
    await motionReady(region);
    await pressByKeyboard(control(region, 'Play demo'));
    await status(region, 'playing');
    await pressByKeyboard(control(region, 'Pause demo'));
    await pressByKeyboard(control(region, 'Play demo'));
    await pressByKeyboard(control(region, 'Pause demo'));
    await linked.player.seek(0);
    await status(region, 'ready');
    await pressByKeyboard(control(region, 'Play demo'));
    await userEvent.click(region.getByRole('button', { name: 'Line' }));
    await status(region, 'done');
    await pressByKeyboard(control(region, 'Replay demo'));
    await status(region, 'done');
    expect(seen(region)).toEqual(view({ ...START, title: 'Events title', draft: 'Events title' }));
    broken = true;
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await pressByKeyboard(control(region, 'Replay demo'));
    await status(region, 'done');
    expect(sdk.calls).toEqual(
      captured('events/fixture', [
        'play',
        'pause',
        'play',
        'pause',
        { seek: 0 },
        'play',
        'takeover',
        'replay',
        'done',
        'replay',
        'error',
      ]),
    );
    expect(checkpoints).toEqual([CHECKPOINTS[0]]);
    expect(trace).toEqual(['reset', 'click:Line', 'reset', 'paste:Events title', 'reset']);
    expect(logged.mock.calls).toEqual([
      ['The Events demo stopped before its end, so it shows its end state.', failure],
    ]);
    expect(linked.player.chapterIndex).toBe(0);
    expect(seen(region)).toEqual(view(END));
  });
});
