import { useLayoutEffect, useRef, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { chapter, DemoControl, type DemoPlayer, drag, PRESSED_ATTRIBUTE, useDemo, wait } from '..';
import { holdClock, preferReducedMotion } from './landing-demo';

const STEP = drag({ role: 'button', name: 'Move note' }, { x: -180, y: -30 }, 1400);
type Position = { x: number; y: number };
const ORIGIN: Position = { x: 0, y: 0 };

function ReaderStep({
  connect,
  observe,
  checkpointWait,
}: {
  connect?: (player: DemoPlayer) => void;
  checkpointWait?: () => Promise<void>;
  observe?: (position: Position, complete: boolean) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const [position, setPosition] = useState(ORIGIN);
  const [history, setHistory] = useState<Position[]>([]);
  const player = useDemo(
    root,
    checkpointWait ? [chapter('Note', [wait(5000)], { calls: [] })] : [wait(5000)],
    {
      applyCheckpoint: checkpointWait,
      reset: () => {},
      showEnd: () => {},
      drag: ({ x, y, complete }) => {
        const next = { x, y };
        setPosition(next);
        if (complete) setHistory((before) => [...before, next]);
        observe?.(next, complete);
      },
    },
    { autoplay: false },
  );
  useLayoutEffect(() => {
    connect?.(player);
  });
  return (
    <section ref={root} aria-label="Reader step">
      <button
        type="button"
        onClick={() => {
          void player.perform(STEP);
        }}
      >
        Move note
      </button>
      <button type="button">Take over</button>
      <output aria-label="Note">{JSON.stringify({ position, history })}</output>
      <DemoControl player={player} />
    </section>
  );
}

it('performs one reader drag over its duration on the held runner clock', async () => {
  holdClock();
  const view = await render(<ReaderStep />);
  await expect.element(view.getByRole('button', { name: 'Play demo' })).toBeVisible();
  const target = view.getByRole('button', { name: 'Move note' });
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(700);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: { x: -90, y: -15 }, history: [] }),
  );
  await vi.advanceTimersByTimeAsync(699);
  expect(target.element().hasAttribute(PRESSED_ATTRIBUTE)).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: STEP.by, history: [STEP.by] }),
  );
  expect(target.element().hasAttribute(PRESSED_ATTRIBUTE)).toBe(false);
  expect(view.getByRole('button', { name: 'Play demo', exact: true }).elements()).toHaveLength(1);
});

it('jumps a reader drag to its end under reduced motion without advancing time', async () => {
  preferReducedMotion();
  holdClock();
  const view = await render(<ReaderStep />);
  view.getByRole('button', { name: 'Move note' }).element().focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(0);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: STEP.by, history: [STEP.by] }),
  );
});

it('ignores a performed step while the script is playing or paused', async () => {
  holdClock();
  let player: DemoPlayer | undefined;
  const view = await render(
    <ReaderStep
      connect={(current) => {
        player = current;
      }}
    />,
  );
  await expect.element(view.getByRole('button', { name: 'Play demo' })).toBeVisible();
  view.getByRole('button', { name: 'Play demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  if (!player) throw new Error('Missing player');
  await player.perform(STEP);
  await vi.advanceTimersByTimeAsync(1400);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: ORIGIN, history: [] }),
  );
  expect(view.getByRole('button', { name: 'Pause demo', exact: true }).elements()).toHaveLength(1);
  player.pause();
  await player.perform(STEP);
  await vi.advanceTimersByTimeAsync(5000);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: ORIGIN, history: [] }),
  );
  expect(view.getByRole('button', { name: 'Play demo', exact: true }).elements()).toHaveLength(1);
});

it('finishes at the destination on Tab takeover and permits another step', async () => {
  holdClock();
  const view = await render(<ReaderStep />);
  await expect.element(view.getByRole('button', { name: 'Play demo' })).toBeVisible();
  const target = view.getByRole('button', { name: 'Move note' });
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(700);
  await userEvent.keyboard('{Tab}');
  await vi.advanceTimersByTimeAsync(1400);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: STEP.by, history: [STEP.by] }),
  );
  expect(target.element().hasAttribute(PRESSED_ATTRIBUTE)).toBe(false);
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(1400);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: STEP.by, history: [STEP.by, STEP.by] }),
  );
});

it('finishes a reader drag at its destination on unmount without later frames', async () => {
  holdClock();
  const frames: { position: Position; complete: boolean }[] = [];
  const view = await render(
    <ReaderStep
      observe={(position, complete) => {
        frames.push({ position, complete });
      }}
    />,
  );
  await expect.element(view.getByRole('button', { name: 'Play demo' })).toBeVisible();
  const target = view.getByRole('button', { name: 'Move note' }).element();
  target.focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(700);
  const before = frames.slice();
  await view.unmount();
  await vi.advanceTimersByTimeAsync(1400);
  expect(frames).toEqual([...before, { position: STEP.by, complete: true }]);
  expect(target.hasAttribute(PRESSED_ATTRIBUTE)).toBe(false);
});

it('refuses a performed step while a chapter seek is pending', async () => {
  holdClock();
  let player: DemoPlayer | undefined;
  let release = () => {};
  const view = await render(
    <ReaderStep
      connect={(current) => {
        player = current;
      }}
      checkpointWait={() =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
      }
    />,
  );
  await expect.element(view.getByRole('button', { name: 'Play demo' })).toBeVisible();
  if (!player) throw new Error('Missing player');
  const seeking = player.seek(0);
  const performing = player.perform(STEP);
  await vi.advanceTimersByTimeAsync(1400);
  await performing;
  const note = view.getByRole('status', { name: 'Note' }).element().textContent;
  const controls = view
    .getByRole('button', { name: /^(Play|Pause|Replay) demo$/ })
    .elements()
    .map((button) => button.getAttribute('aria-label'));
  release();
  await seeking;
  expect({ note, controls }).toEqual({
    note: JSON.stringify({ position: ORIGIN, history: [] }),
    controls: ['Play demo'],
  });
  expect(view.getByRole('button', { name: 'Play demo', exact: true }).elements()).toHaveLength(1);
});
