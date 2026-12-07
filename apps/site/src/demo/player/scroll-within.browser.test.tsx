import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { holdClock } from '../test/landing-demo';
import { silentCursor } from './cursor';
import { abortError, createPausableClock } from './pausable-clock';
import { performStep } from './perform-step';
import { runScript } from './run-script';
import { compileScript, scrollWithin } from './script';

function Gallery() {
  return (
    <section aria-label="Gallery" style={{ height: 100, width: 200, overflow: 'auto' }}>
      <div style={{ height: 300 }} />
      <button type="button">Grouped column</button>
      <div style={{ height: 200 }} />
    </section>
  );
}
const container = { role: 'region', name: 'Gallery' };
const target = { role: 'button', name: 'Grouped column' };
it('scrolls only its named container, pauses and aborts without moving focus or the page', async () => {
  holdClock();
  const view = await render(<Gallery />);
  const gallery = view.getByRole('region', { name: 'Gallery' }).element();
  const before = { x: scrollX, y: scrollY, active: document.activeElement };
  const clock = createPausableClock();
  const abort = new AbortController();
  const done = runScript(compileScript([scrollWithin(container, target, 1000)], { moveMs: 200 }), {
    root: view.container,
    clock,
    signal: abort.signal,
    cursor: silentCursor(clock),
    island: {},
    caption: () => {},
  }).catch((error: unknown) => error);
  await act(() => vi.advanceTimersByTimeAsync(199));
  expect(gallery.scrollTop).toBe(0);
  await act(() => vi.advanceTimersByTimeAsync(501));
  expect(gallery.scrollTop).toBeGreaterThan(0);
  const held = gallery.scrollTop;
  clock.pause();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(gallery.scrollTop).toBe(held);
  await act(async () => {
    abort.abort(abortError());
    await done;
  });
  expect(await done).toMatchObject({ name: 'AbortError' });
  expect({
    top: gallery.scrollTop,
    x: scrollX,
    y: scrollY,
    active: document.activeElement,
  }).toEqual({ top: held, ...before });
});
it('reveals a target in a reduced-motion reader step, and leaves an already visible target in place', async () => {
  const view = await render(<Gallery />);
  const gallery = view.getByRole('region', { name: 'Gallery' }).element();
  const button = view.getByRole('button', { name: 'Grouped column' }).element();
  const step = scrollWithin(container, target);
  await performStep(view.container, step, () => ({}), false, 'scroll').done;
  const box = button.getBoundingClientRect();
  const pane = gallery.getBoundingClientRect();
  expect({
    visible: box.top >= pane.top && box.bottom <= pane.bottom,
    x: gallery.scrollLeft,
  }).toEqual({ visible: true, x: 0 });
  const top = gallery.scrollTop;
  await performStep(view.container, step, () => ({}), false, 'scroll').done;
  expect(gallery.scrollTop).toBe(top);
});
it('refuses invalid scroll durations before playback', () => {
  for (const ms of [-1, Number.NaN, Number.POSITIVE_INFINITY])
    expect(() => compileScript([scrollWithin(container, target, ms)])).toThrow(/scroll.*finite/);
});
