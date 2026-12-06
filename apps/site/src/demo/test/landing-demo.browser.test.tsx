import { useRef, useState } from 'react';
import { expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { loadMotionTools } from '../../scripts/motion/register';
import { drag, withoutFocusMove } from '..';
import { gsapCursor } from '../player/cursor';
import { readerControl } from './describe-demo';
import { holdClock, recordFocusMoves, releaseClock, walkScript } from './landing-demo';

function DragFixture() {
  const start = useRef({ x: 0, y: 0 });
  const [drop, setDrop] = useState({ x: 0, y: 0 });
  return (
    <section aria-label="Reader drag">
      <button
        type="button"
        style={{ width: 300, height: 200, touchAction: 'none' }}
        onPointerDown={(event) => {
          start.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) =>
          setDrop({ x: event.clientX - start.current.x, y: event.clientY - start.current.y })
        }
      >
        Move sample
      </button>
      <output aria-label="Drop">{JSON.stringify(drop)}</output>
    </section>
  );
}

it('walks a measured drag through the real reader gesture and returns its target', async () => {
  await render(<DragFixture />);
  const root = page.getByRole('region', { name: 'Reader drag' }).element();
  if (!(root instanceof HTMLElement)) throw new Error('Missing drag fixture');
  const walked = await walkScript(root, [
    drag({ role: 'button', name: 'Move sample' }, () => ({ x: 40, y: 30 }), 900),
  ]);
  expect(walked.map((element) => ({ role: element.tagName, text: element.textContent }))).toEqual([
    { role: 'BUTTON', text: 'Move sample' },
  ]);
  await expect.element(page.getByLabelText('Drop')).toHaveTextContent('{"x":40,"y":30}');
});

function CursorFixture() {
  return (
    <section aria-label="Cursor clock" style={{ position: 'relative', width: 300, height: 200 }}>
      <button
        type="button"
        style={{ position: 'absolute', left: 20, top: 20, width: 100, height: 40 }}
      >
        Travel target
      </button>
      <span
        role="img"
        aria-label="Clock cursor"
        style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1 }}
      />
    </section>
  );
}
async function clockCursor() {
  await render(<CursorFixture />);
  const root = page.getByRole('region', { name: 'Cursor clock' }).element();
  const pointer = page.getByRole('img', { name: 'Clock cursor' }).element();
  const target = page.getByRole('button', { name: 'Travel target' }).element();
  if (
    !(root instanceof HTMLElement) ||
    !(pointer instanceof HTMLElement) ||
    !(target instanceof HTMLElement)
  )
    throw new Error('Missing clock cursor controls');
  const cursor = gsapCursor(pointer, root, await loadMotionTools());
  const controller = new AbortController();
  onTestFinished(() => {
    controller.abort();
    cursor.hide();
  });
  return {
    cursor,
    controller,
    target,
    position: () => {
      const origin = root.getBoundingClientRect();
      const box = pointer.getBoundingClientRect();
      return { x: Math.round(box.left - origin.left), y: Math.round(box.top - origin.top) };
    },
  };
}

it('finishes GSAP travel after releasing the frame clock in the same test', async () => {
  holdClock({ frames: true });
  const { cursor, target, controller, position } = await clockCursor();
  cursor.appear();
  expect(position()).toEqual({ x: 264, y: 180 });
  await releaseClock();
  let landed = false;
  const travel = cursor.travelTo(target, 40, controller.signal).then(
    () => {
      landed = true;
    },
    (error: unknown) => {
      if (!controller.signal.aborted) throw error;
    },
  );
  await expect.poll(() => ({ landed, ...position() })).toEqual({ landed: true, x: 75, y: 44 });
  await travel;
});

it('keeps a pointer-transparent fields control as a takeover candidate', async () => {
  await render(
    <section aria-label="Takeover candidates">
      <button type="button" className="part-target" style={{ pointerEvents: 'none' }}>
        Chart proxy
      </button>
      <fieldset style={{ pointerEvents: 'none' }}>
        <legend>Fields</legend>
        <input aria-label="Reader field" />
      </fieldset>
      <button type="button">Fallback action</button>
    </section>,
  );
  const root = page.getByRole('region', { name: 'Takeover candidates' });
  const candidate = readerControl({ root }, true);
  expect({
    name: candidate.getAttribute('aria-label'),
    pointerEvents: getComputedStyle(candidate).pointerEvents,
  }).toEqual({ name: 'Reader field', pointerEvents: 'none' });
});

it('skips a pointer-transparent script proxy without skipping reader fields', async () => {
  await render(
    <section aria-label="Script proxy">
      <button type="button" style={{ pointerEvents: 'none' }}>
        Script part
      </button>
      <button type="button">Reader action</button>
    </section>,
  );
  const root = page.getByRole('region', { name: 'Script proxy' });
  const proxies = [{ role: 'button', name: 'Script part', proxy: 'chart part' }];
  expect(readerControl({ root }, true, proxies).textContent).toBe('Reader action');
  expect(readerControl({ root }, false, proxies).textContent).toBe('Script part');
});

it.each([
  { kind: 'synchronous', expected: [] },
  { kind: 'unrestored', expected: ['Inside chart'] },
  { kind: 'next frame', expected: ['Inside chart', 'Reader control'] },
  { kind: 'outside', expected: ['Outside chart', 'Reader control'] },
])('records the $kind SVG focus path', async ({ kind, expected }) => {
  await render(
    <>
      <section aria-label="Focus recorder">
        <button type="button" aria-label="Reader control">
          Reader
        </button>
        <svg role="img" aria-label="Inside chart" tabIndex={-1}>
          <title>Inside chart</title>
        </svg>
      </section>
      <svg role="img" aria-label="Outside chart" tabIndex={-1}>
        <title>Outside chart</title>
      </svg>
    </>,
  );
  const root = page.getByRole('region', { name: 'Focus recorder' });
  const reader = root.getByRole('button', { name: 'Reader control' }).element();
  const chart = page
    .getByRole('img', { name: kind === 'outside' ? 'Outside chart' : 'Inside chart' })
    .element();
  if (!(reader instanceof HTMLElement) || !(chart instanceof SVGElement))
    throw new Error('Missing focus controls');
  reader.focus();
  const recording = recordFocusMoves(root, reader);
  onTestFinished(recording.stop);
  chart.focus();
  if (kind === 'next frame')
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        reader.focus();
        resolve();
      }),
    );
  else if (kind !== 'unrestored') reader.focus();
  await Promise.resolve();
  expect(recording.moves()).toEqual(expected);
  expect(document.activeElement?.getAttribute('aria-label')).toBe(
    kind === 'unrestored' ? 'Inside chart' : 'Reader control',
  );
});

it('accepts chart focus restored to the page body by blur', async () => {
  await render(
    <section aria-label="Body recorder">
      <svg role="img" aria-label="Chart" tabIndex={-1}>
        <title>Chart</title>
      </svg>
    </section>,
  );
  const root = page.getByRole('region', { name: 'Body recorder' });
  const chart = root.getByRole('img', { name: 'Chart' }).element();
  if (!(chart instanceof SVGElement)) throw new Error('Missing chart');
  const recording = recordFocusMoves(root, document.body);
  onTestFinished(recording.stop);
  const bodyAttributes = new MutationObserver(() => {});
  bodyAttributes.observe(document.body, { attributes: true });
  onTestFinished(() => bodyAttributes.disconnect());
  withoutFocusMove(() => chart.focus());
  await Promise.resolve();
  expect({
    moves: recording.moves(),
    active: document.activeElement?.tagName,
    tabIndex: document.body.getAttribute('tabindex'),
    bodyAttributes: bodyAttributes.takeRecords().map((record) => record.attributeName),
  }).toEqual({ moves: [], active: 'BODY', tabIndex: null, bodyAttributes: [] });
});

it('does not cancel a reader scroll when the action focuses without scrolling', async () => {
  await render(
    <section aria-label="Scroll fixture" style={{ height: 4000 }}>
      <svg role="img" aria-label="Scroll chart" tabIndex={-1}>
        <title>Scroll chart</title>
      </svg>
    </section>,
  );
  const chart = page.getByRole('img', { name: 'Scroll chart' }).element();
  if (!(chart instanceof SVGElement)) throw new Error('Missing chart');
  onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  window.scrollTo({ top: 0, behavior: 'instant' });
  window.scrollTo({ top: 1500, behavior: 'smooth' });
  await expect.poll(() => window.scrollY > 0 && window.scrollY < 1500).toBe(true);
  const during = window.scrollY;
  // OpenChart #177 must supply preventScroll. This checks that our wrapper then
  // leaves the reader's scroll alone, rather than cancelling on any focus move.
  withoutFocusMove(() => chart.focus({ preventScroll: true }));
  expect({ active: document.activeElement?.tagName, y: window.scrollY }).toEqual({
    active: 'BODY',
    y: during,
  });
  await expect.poll(() => window.scrollY).toBe(1500);
});
