import { act, useState } from 'react';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { holdClock } from '../test/landing-demo';
import { silentCursor } from './cursor';
import { abortError, createPausableClock } from './pausable-clock';
import { performStep } from './perform-step';
import { runScript } from './run-script';
import { compileScript, hover } from './script';

function Header() {
  const [state, setState] = useState('Resting');
  const [pointer, setPointer] = useState('Resting');
  return (
    <div>
      <button
        type="button"
        onPointerEnter={() => setPointer('Hovered')}
        onPointerLeave={() => setPointer('Resting')}
        onMouseEnter={() => setState('Hovered')}
        onMouseLeave={() => setState('Resting')}
        onClick={() => setState('Clicked')}
      >
        Year
      </button>
      <output aria-label="Header state">
        {state} / {pointer}
      </output>
    </div>
  );
}
const target = { role: 'button', name: 'Year' };

it('travels before hovering, holds through a pause, and clears hover on abort without clicking or moving focus', async () => {
  holdClock();
  const view = await render(<Header />);
  const root = view.container;
  const active = document.activeElement;
  const clock = createPausableClock();
  const abort = new AbortController();
  const done = runScript(compileScript([hover(target, 1000)], { moveMs: 200 }), {
    root,
    clock,
    signal: abort.signal,
    cursor: silentCursor(clock),
    island: {},
    caption: () => {},
  }).catch((error: unknown) => error);
  const state = () => ({
    text: view.getByRole('status', { name: 'Header state' }).element().textContent,
    focus: document.activeElement,
  });
  await act(() => vi.advanceTimersByTimeAsync(199));
  expect(state()).toEqual({ text: 'Resting / Resting', focus: active });
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(state()).toEqual({ text: 'Hovered / Hovered', focus: active });
  clock.pause();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(state()).toEqual({ text: 'Hovered / Hovered', focus: active });
  clock.resume();
  await act(async () => {
    abort.abort(abortError());
    await done;
  });
  expect(await done).toMatchObject({ name: 'AbortError' });
  expect(state()).toEqual({ text: 'Resting / Resting', focus: active });
});

it('shows hover without travel for a reduced-motion reader step and releases it after its hold', async () => {
  holdClock();
  const view = await render(<Header />);
  const performed = performStep(view.container, hover(target, 1000), () => ({}), false, 'hover');
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(view.getByRole('status', { name: 'Header state' }).element().textContent).toBe(
    'Hovered / Hovered',
  );
  await act(() => vi.advanceTimersByTimeAsync(999));
  expect(view.getByRole('status', { name: 'Header state' }).element().textContent).toBe(
    'Hovered / Hovered',
  );
  await act(() => vi.advanceTimersByTimeAsync(1));
  await performed.done;
  expect(view.getByRole('status', { name: 'Header state' }).element().textContent).toBe(
    'Resting / Resting',
  );
});
