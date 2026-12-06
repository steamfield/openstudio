import { useLayoutEffect, useRef, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DemoControl, type DemoPlayer, drag, PRESSED_ATTRIBUTE, useDemo, wait } from '..';
import { holdClock, preferReducedMotion } from './landing-demo';

const STEP = drag({ role: 'button', name: 'Move note' }, { x: -180, y: -30 }, 1400);
type Position = { x: number; y: number };
const ORIGIN: Position = { x: 0, y: 0 };

function ReaderStep({
  connect,
  observe,
}: {
  connect?: (player: DemoPlayer) => void;
  observe?: (position: Position, complete: boolean) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const [position, setPosition] = useState(ORIGIN);
  const [history, setHistory] = useState<Position[]>([]);
  const player = useDemo(
    root,
    [wait(5000)],
    {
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
  player.pause();
  await player.perform(STEP);
  await vi.advanceTimersByTimeAsync(5000);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: ORIGIN, history: [] }),
  );
});

it('drops at the last frame on reader takeover and permits another step', async () => {
  holdClock();
  const view = await render(<ReaderStep />);
  await expect.element(view.getByRole('button', { name: 'Play demo' })).toBeVisible();
  const target = view.getByRole('button', { name: 'Move note' });
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(700);
  view.getByRole('button', { name: 'Take over' }).element().focus();
  await userEvent.keyboard('{Shift}');
  await vi.advanceTimersByTimeAsync(1400);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: { x: -90, y: -15 }, history: [{ x: -90, y: -15 }] }),
  );
  expect(target.element().hasAttribute(PRESSED_ATTRIBUTE)).toBe(false);
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(1400);
  expect(view.getByRole('status', { name: 'Note' }).element().textContent).toBe(
    JSON.stringify({ position: STEP.by, history: [{ x: -90, y: -15 }, STEP.by] }),
  );
});

it('ends a reader drag at its last frame on unmount without later frames', async () => {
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
  expect(frames).toEqual([...before, { position: { x: -90, y: -15 }, complete: true }]);
  expect(target.hasAttribute(PRESSED_ATTRIBUTE)).toBe(false);
});
