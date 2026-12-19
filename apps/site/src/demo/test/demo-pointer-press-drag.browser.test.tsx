/**
 * The pointer press and drag, and resolveTarget.
 * The demo pointer player in Chromium, driving the shared fixture island from demo-pointer.test-support.tsx: GSAP, the
 * clock and the island run for real, and tests that need the script held mid-step freeze timeouts.
 */

import '../../styles/global.css';
import { within } from '@testing-library/dom';
import { type RefObject, useRef, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Locator } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  click,
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  type DemoStep,
  type DemoTarget,
  drag,
  PRESSED_ATTRIBUTE,
  resolveTarget,
  useDemo,
} from '..';
import {
  browserMatches,
  control,
  cursorIn,
  Fixture,
  inside,
  island,
  pressByKeyboard,
  START,
  STEADY,
  seen,
  view,
} from './demo-pointer.test-support';
import {
  advanceDemoClock,
  holdClock,
  holdDemoMotion,
  playUntil,
  playUntilReady,
} from './landing-demo';

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

/** How far the knob fixture's script drags its Width knob, in px. */
const KNOB_DRAG = 120;

const KNOB_SCRIPT: readonly DemoStep[] = [
  click({ role: 'button', name: 'Nudge' }),
  drag({ role: 'slider', name: 'Width' }, { x: KNOB_DRAG, y: 0 }, 400),
];

/** An island with a button and a knob the script drags; the island moves the knob in its `drag` handler. */
function KnobFixture({ label }: { label: string }) {
  const rootRef = useRef<HTMLElement | null>(null);
  const [nudged, setNudged] = useState(true);
  const [left, setLeft] = useState(KNOB_DRAG);
  const dragFrom = useRef<number | null>(null);
  const handlers: DemoHandlers = {
    reset: () => {
      setNudged(false);
      setLeft(0);
    },
    showEnd: () => {
      setNudged(true);
      setLeft(KNOB_DRAG);
    },
    drag: ({ x, complete }) => {
      dragFrom.current ??= left;
      setLeft(dragFrom.current + x);
      if (complete) dragFrom.current = null;
    },
  };
  const player = useDemo(rootRef, KNOB_SCRIPT, handlers, { timing: STEADY, label });
  return (
    <section
      ref={rootRef as RefObject<HTMLElement>}
      aria-label={label}
      style={{ position: 'relative', padding: 16, height: 160 }}
    >
      <button type="button" onClick={() => setNudged(true)}>
        Nudge
      </button>
      <p>Nudged: {nudged ? 'yes' : 'no'}</p>
      <p>Player: {player.status}</p>
      <div
        role="slider"
        aria-label="Width"
        aria-valuenow={left}
        tabIndex={0}
        style={{ position: 'absolute', left: 16 + left, top: 100, width: 24, height: 24 }}
      />
      <DemoPointer player={player} />
      <DemoControl player={player} />
    </section>
  );
}

// Let the browser resolve both rgb() and color-mix() into a pixel.
function paintAlpha(color: string) {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) throw new Error('Could not measure the press color.');
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return context.getImageData(0, 0, 1, 1).data[3];
}

function pressRing(region: Locator) {
  return region.getByRole('img', { name: 'Demo press', includeHidden: true });
}

/** Follow the painted ring, independent of the travelling arrow. */
function paintedRing(ring: Element) {
  const style = getComputedStyle(ring);
  if (style.visibility !== 'visible' || Number(style.opacity) === 0) return null;
  const box = ring.getBoundingClientRect();
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    size: box.width,
    opacity: Number(style.opacity),
  };
}

/** One frame of the knob island as the player draws it. */
type KnobFrame = {
  knob: { left: number; pressed: boolean };
  tip: number;
  ring: ReturnType<typeof paintedRing>;
};

/** Reads the knob island in `region` every frame until `until` shows, then returns the frames. */
async function framesUntil(region: Locator, until: Locator): Promise<KnobFrame[]> {
  const frames: KnobFrame[] = [];
  const cursor = cursorIn(region).element().parentElement as HTMLElement;
  const ring = pressRing(region).element();
  const knob = region.getByRole('slider', { name: 'Width' }).element();
  let reading = true;
  const read = () => {
    if (!reading) return;
    frames.push({
      knob: {
        left: knob.getBoundingClientRect().left,
        pressed: knob.hasAttribute(PRESSED_ATTRIBUTE),
      },
      tip: cursor.getBoundingClientRect().left,
      ring: paintedRing(ring),
    });
    requestAnimationFrame(read);
  };
  requestAnimationFrame(read);
  try {
    await playUntil(until, { stepMs: 16 });
  } finally {
    reading = false;
  }
  return frames;
}

describe('the pointer press and drag', () => {
  test.each([false, true])(
    'a %s coarse pointer travels to the control before pressing and shrinks on press',
    async (coarse) => {
      browserMatches(COARSE_POINTER_QUERY, coarse);
      holdClock();
      await render(
        <Fixture
          label="Arrow"
          timing={{ moveMs: 600, pressMs: 300 }}
          script={[click({ role: 'button', name: 'Grouped column' })]}
        />,
      );
      const region = island('Arrow');
      const target = region.getByRole('button', { name: 'Grouped column' });
      const pointer = cursorIn(region);
      await expect.element(pointer).toBeVisible();
      const cursor = pointer.element().parentElement;
      if (!cursor) throw new Error('The pointer has no positioned frame.');
      const ring = pressRing(region).element();
      expect(getComputedStyle(ring).pointerEvents).toBe('none');
      const frames: {
        x: number;
        y: number;
        scale: number;
        pressed: boolean;
        ring: ReturnType<typeof paintedRing>;
      }[] = [];
      let recording = true;
      const read = () => {
        if (!recording) return;
        const box = cursor.getBoundingClientRect();
        frames.push({
          x: box.left,
          y: box.top,
          ring: paintedRing(ring),
          scale: new DOMMatrix(getComputedStyle(cursor).transform).a,
          pressed: target.element().hasAttribute(PRESSED_ATTRIBUTE),
        });
        requestAnimationFrame(read);
      };
      read();
      try {
        await playUntil(control(region, 'Replay demo'), { stepMs: 16 });
      } finally {
        recording = false;
      }
      const box = target.element().getBoundingClientRect();
      const inTarget = (frame: { x: number; y: number }) => inside(frame, box);
      const press = frames.findIndex((frame) => frame.pressed);
      expect(press).toBeGreaterThan(0);
      expect(frames.slice(0, press).some((frame) => !inTarget(frame))).toBe(true);
      expect(frames.slice(0, press).some(inTarget)).toBe(true);
      expect(frames.filter((frame) => frame.pressed).every(inTarget)).toBe(true);
      expect(frames.some((frame) => frame.scale < 1)).toBe(true);
      expect(frames.slice(0, press).every((frame) => frame.ring === null)).toBe(true);
      const circles = frames.flatMap((frame) => (frame.ring ? [frame.ring] : []));
      const first = circles[0];
      const last = circles.at(-1);
      if (!first || !last) throw new Error('The simulated click did not paint a ring.');
      expect(circles.every(inTarget)).toBe(true);
      for (const frame of frames) {
        if (!frame.ring) continue;
        // Allow for the one-pixel inset of the arrowhead inside the SVG.
        expect(Math.abs(frame.ring.x - frame.x)).toBeLessThan(2);
        expect(Math.abs(frame.ring.y - frame.y)).toBeLessThan(2);
      }
      expect(last.size).toBeGreaterThan(first.size);
      expect(last.opacity).toBeLessThan(first.opacity);
      expect(paintedRing(ring)).toBeNull();
      expect(seen(region)).toEqual(view({ ...START, chartType: 'Grouped column' }));
    },
  );

  test('pausing holds the press ring and taking over clears it immediately', async () => {
    holdClock();
    await holdDemoMotion();
    await render(
      <Fixture
        label="Interrupt"
        timing={{ moveMs: 100, pressMs: 300 }}
        script={[click({ role: 'button', name: 'Grouped column' })]}
      />,
    );
    const region = island('Interrupt');
    await expect.element(cursorIn(region)).toBeInTheDocument();
    const ring = pressRing(region).element();
    const target = region.getByRole('button', { name: 'Grouped column' });
    await playUntilReady(() => target.element().hasAttribute(PRESSED_ATTRIBUTE), { stepMs: 16 });
    await advanceDemoClock(48);
    await pressByKeyboard(control(region, 'Pause demo'));
    const held = paintedRing(ring);
    expect(held).not.toBeNull();
    const style = getComputedStyle(ring);
    expect(Number.parseFloat(style.borderTopWidth)).toBeGreaterThan(0);
    expect(paintAlpha(style.borderTopColor)).toBe(255);
    const wash = paintAlpha(style.backgroundColor);
    expect(wash).toBeGreaterThan(0);
    expect(wash).toBeLessThan(255);
    await advanceDemoClock(600);
    expect(paintedRing(ring)).toEqual(held);
    await pressByKeyboard(control(region, 'Play demo'));
    await advanceDemoClock(48);
    expect(paintedRing(ring)?.size).toBeGreaterThan(held?.size ?? 0);
    await pressByKeyboard(region.getByRole('button', { name: 'Line', exact: true }));
    expect(paintedRing(ring)).toBeNull();
    await expect.element(control(region, 'Replay demo')).toBeVisible();
  });

  test('a drag holds the press and moves the control with the pointer to where it lets go', async () => {
    holdClock();
    await render(<KnobFixture label="Drags" />);
    const drags = island('Drags');
    await expect.element(cursorIn(drags)).toBeVisible();
    const knob = drags.getByRole('slider', { name: 'Width' });
    const origin = knob.element().getBoundingClientRect();
    const from = origin.left;
    const frames = await framesUntil(drags, control(drags, 'Replay demo'));

    const held = frames.filter((frame) => frame.knob.pressed);
    const pickup = held.filter((frame) => frame.ring && frame.knob.left > from);
    expect(pickup.some((frame) => frame.ring && frame.tip > origin.right)).toBe(true);
    expect(pickup.every((frame) => frame.ring && inside(frame.ring, origin))).toBe(true);
    expect(paintedRing(pressRing(drags).element())).toBeNull();
    const lefts = [...new Set(held.map((frame) => Math.round(frame.knob.left - from)))];
    // The knob glides rightward through places between, and ends the full distance on.
    expect(lefts.length).toBeGreaterThan(3);
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    expect(Math.max(...lefts)).toBeLessThanOrEqual(KNOB_DRAG);
    expect(Math.round((frames.at(-1)?.knob.left ?? 0) - from)).toBe(KNOB_DRAG);
    // The pointer moves with it: the arrow's tip keeps the same place on the knob. The pointer
    // moves at once and the knob on React's next render, so a frame between the two shows the
    // knob one drag step behind; a pointer that left the knob would be the whole drag apart.
    const grips = held.map((frame) => frame.tip - frame.knob.left);
    const step = Math.max(...lefts.slice(1).map((left, index) => left - (lefts[index] ?? 0)));
    expect(Math.max(...grips) - Math.min(...grips)).toBeLessThan(step + 2);
    expect(step).toBeLessThan(KNOB_DRAG / 2);
    expect(knob.element().hasAttribute(PRESSED_ATTRIBUTE)).toBe(false);
    expect(knob.element().getAttribute('aria-valuenow')).toBe(String(KNOB_DRAG));
  });
});

describe('resolveTarget', () => {
  test('finds the element Testing Library finds by role, for header cells and hidden twins', async () => {
    await render(
      <section aria-label="Lookups">
        <table>
          <tbody>
            <tr>
              <th>Country</th>
              <th scope="col">2024</th>
            </tr>
            <tr>
              <th scope="row">France</th>
              <td>12</td>
            </tr>
          </tbody>
        </table>
        <button type="button">Sort</button>
        <button type="button" style={{ visibility: 'hidden' }}>
          Sort
        </button>
      </section>,
    );
    const root = island('Lookups').element() as HTMLElement;
    const targets: DemoTarget[] = [
      { role: 'columnheader', name: 'Country' },
      { role: 'columnheader', name: '2024' },
      { role: 'rowheader', name: 'France' },
      { role: 'button', name: 'Sort' },
    ];
    for (const target of targets) {
      const expected = within(root).getByRole(target.role, { name: target.name });
      expect(resolveTarget(root, target)).toBe(expected);
    }
  });
});
