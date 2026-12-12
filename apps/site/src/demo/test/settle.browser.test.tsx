import { useRef, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, DemoControl, DemoPointer, settle, useDemo } from '..';
import { browserMatches, holdClock } from './landing-demo';

function SettlingDemo({ append }: { append: (event: string) => void }) {
  const root = useRef<HTMLElement>(null);
  const player = useDemo(root, [settle()], {
    reset: () => append('reset'),
    showEnd: () => append('end'),
    settle: async ({ delay, signal }) => {
      append('waiting');
      signal.addEventListener('abort', () => append('released'), { once: true });
      await delay(1500);
      append('settled');
    },
  });
  return (
    <section ref={root} aria-label="Settling demo">
      <button type="button" data-demo-control="" onClick={player.replay}>
        Restart demo
      </button>
      <DemoControl player={player} />
      <DemoPointer player={player} />
    </section>
  );
}
function Harness() {
  const [events, setEvents] = useState<string[]>([]);
  const [shown, setShown] = useState(true);
  const append = (event: string) => setEvents((before) => [...before, event]);
  return (
    <>
      <output aria-label="Settle events">{events.join(', ')}</output>
      {shown ? <SettlingDemo append={append} /> : null}
      <button type="button" onClick={() => setShown(false)}>
        Remove demo
      </button>
    </>
  );
}
const events = () => page.getByLabelText('Settle events').element().textContent;
async function press(name: string) {
  page
    .getByRole('button', { name: `${name} demo`, exact: true })
    .element()
    .focus();
  await userEvent.keyboard('{Enter}');
}

it('the settle delay holds through Pause and resumes with its running time left', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  // The pausable delay measures elapsed time with performance.now as well as timeouts.
  holdClock({ frames: true });
  await render(<Harness />);
  await expect.poll(events).toBe('reset, waiting');
  await press('Pause');
  await vi.advanceTimersByTimeAsync(6000);
  vi.advanceTimersToNextFrame();
  expect(events()).toBe('reset, waiting');
  await press('Play');
  await vi.advanceTimersByTimeAsync(1500);
  await expect.poll(events).toBe('reset, waiting, settled, released');
  expect(page.getByRole('button', { name: 'Replay demo' }).query()).not.toBeNull();
});

it('Replay aborts the old settle before resetting and starting its replacement', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  await render(<Harness />);
  await expect.poll(events).toBe('reset, waiting');
  await press('Restart');
  await expect.poll(events).toBe('reset, waiting, released, reset, waiting');
  await vi.advanceTimersByTimeAsync(1500);
  await expect.poll(events).toBe('reset, waiting, released, reset, waiting, settled, released');
});

it('disposing a pending settle aborts its signal and releases the wait', async () => {
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  await render(<Harness />);
  await expect.poll(events).toBe('reset, waiting');
  await press('Remove');
  await vi.advanceTimersByTimeAsync(6000);
  expect(events()).toBe('reset, waiting, released, end');
});
