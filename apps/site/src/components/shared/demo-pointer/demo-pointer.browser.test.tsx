/**
 * The demo pointer player in Chromium, driving a small fixture island the way
 * a landing section uses it: a chart-type toggle, a title field the island
 * owns (its commit closes over the island's state, as a real section's
 * `runOperation` call closes over its project), a link into the editor, a
 * download link, a download button, and a fake `whenDrawn`. GSAP, the clock
 * and the island run for real; tests that need the script held mid-step freeze
 * timeouts (the player's clock) and let the condition waits advance them.
 * Reduced motion and a coarse pointer are browser preferences, so `matchMedia`
 * answers for them; a finger is Chromium's own touch input, sent over CDP.
 */
import { within } from '@testing-library/dom';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { loadMotionTools } from '../../../scripts/motion/register';
import { scriptTargets } from '../../../test/script-targets';
import {
  COARSE_POINTER_QUERY,
  click,
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  type DemoStep,
  type DemoTarget,
  type DemoTiming,
  drag,
  PRESSED_ATTRIBUTE,
  resolveTarget,
  settle,
  type,
  useDemoPointer,
} from './index';

/** The island's state: what the server renders (the script's end) and where the script starts. */
type IslandState = {
  chartType: string;
  title: string;
  draft: string;
  saved: string;
};

const END: IslandState = {
  chartType: 'Grouped column',
  title: 'Revenue by quarter',
  draft: 'Revenue by quarter',
  saved: 'Saved demo.png',
};
const START: IslandState = {
  chartType: 'Line',
  title: 'Draft title',
  draft: 'Draft title',
  saved: '',
};
/** Where the script is after its first click, with "R" typed. */
const FIRST_LETTER: IslandState = { ...START, chartType: END.chartType, draft: 'R' };

const SCRIPT: readonly DemoStep[] = [
  click({ role: 'button', name: 'Grouped column' }),
  settle(),
  type({ role: 'textbox', name: 'Title' }, 'Revenue by quarter'),
  click({ role: 'link', name: 'Open the editor' }),
  click({ role: 'link', name: 'Download CSV' }),
  click({ role: 'button', name: 'Download PNG' }),
];
const MISNAMED: readonly DemoStep[] = [
  click({ role: 'button', name: 'Grouped column' }),
  click({ role: 'button', name: 'Stacked area' }),
];

/** Quick, for tests that only need the script played through. */
const FAST: Partial<DemoTiming> = { moveMs: 30, pressMs: 10, perCharacterMs: 5 };
/** Slow enough travel that a condition wait sees the start state before the first click lands. */
const STEADY: Partial<DemoTiming> = { moveMs: 150, pressMs: 20, perCharacterMs: 5 };
/** Typing slow enough, on a frozen clock, to stop or pause between two characters. */
const TYPING: Partial<DemoTiming> = { moveMs: 30, pressMs: 10, perCharacterMs: 200 };
/** A short settle deadline, for the redraw that never comes. */
const SHORT_SETTLE: Partial<DemoTiming> = { ...FAST, settleTimeoutMs: 1000 };

type FixtureProps = {
  label: string;
  script?: readonly DemoStep[];
  timing?: Partial<DemoTiming>;
  /** Hands the player a new script array and timing object on every render. */
  fresh?: boolean;
  /** Redraws the Download PNG button as a new element on every frame. */
  redrawEachFrame?: boolean;
  /** A whenDrawn that never resolves. */
  neverDrawn?: boolean;
};

/** A landing island in miniature, wired to the player as a section would be. */
function Fixture({
  label,
  script = SCRIPT,
  timing = FAST,
  fresh,
  redrawEachFrame,
  neverDrawn,
}: FixtureProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<IslandState>(END);
  const [downloads, setDownloads] = useState(0);
  const [frame, setFrame] = useState(0);
  const update = (change: Partial<IslandState>) => setState((before) => ({ ...before, ...change }));
  useEffect(() => {
    if (!redrawEachFrame) return;
    let request = requestAnimationFrame(function next() {
      setFrame((count) => count + 1);
      request = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(request);
  }, [redrawEachFrame]);
  const handlers: DemoHandlers = {
    reset: () => setState(START),
    showEnd: () => setState(END),
    // Not a functional update: it writes over the island's whole state as this render saw it.
    type: ({ text, complete }) =>
      setState({ ...state, draft: text, ...(complete ? { title: text } : {}) }),
    settle: () =>
      neverDrawn ? new Promise(() => {}) : new Promise((resolve) => requestAnimationFrame(resolve)),
  };
  const player = useDemoPointer(rootRef, fresh ? [...script] : script, handlers, {
    timing: fresh ? { ...timing } : timing,
    label,
  });
  return (
    <section
      ref={rootRef as RefObject<HTMLElement>}
      aria-label={label}
      style={{ position: 'relative', padding: 16 }}
    >
      <h3>{state.title}</h3>
      <p>Chart type: {state.chartType}</p>
      {['Line', 'Grouped column'].map((chartType) => (
        <button
          key={chartType}
          type="button"
          aria-pressed={state.chartType === chartType}
          onClick={() => update({ chartType })}
        >
          {chartType}
        </button>
      ))}
      <label>
        Title
        <input
          value={state.draft}
          onChange={(event) => update({ draft: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') update({ title: state.draft });
          }}
        />
      </label>
      <a href="#editor">Open the editor</a>
      <a href="data:text/csv,quarter%2Crevenue" download="demo.csv">
        Download CSV
      </a>
      <button
        key={redrawEachFrame ? frame : 'download'}
        type="button"
        onClick={() => {
          update({ saved: 'Saved demo.png' });
          if (!player.playing) setDownloads((count) => count + 1);
        }}
      >
        Download PNG
      </button>
      <p>Activity: {state.saved || 'none'}</p>
      <p>Downloads: {downloads}</p>
      <DemoPointer player={player} />
      <DemoControl player={player} />
    </section>
  );
}

/** The island named `label`. */
function island(label: string): Locator {
  return page.getByRole('region', { name: label });
}

/** What a reader sees in an island: its title, chart type, field, activity line and download count. */
function seen(region: Locator) {
  const field = region.getByRole('textbox', { name: 'Title' }).element() as HTMLInputElement;
  return {
    title: region.getByRole('heading').element().textContent,
    chartType: region.getByText(/^Chart type:/).element().textContent,
    field: field.value,
    activity: region.getByText(/^Activity:/).element().textContent,
    downloads: region.getByText(/^Downloads:/).element().textContent,
  };
}

/** What `seen` reads for an island in `state` with `downloads` real downloads. */
function view(state: IslandState, downloads = 0): ReturnType<typeof seen> {
  return {
    title: state.title,
    chartType: `Chart type: ${state.chartType}`,
    field: state.draft,
    activity: `Activity: ${state.saved || 'none'}`,
    downloads: `Downloads: ${downloads}`,
  };
}

/** Puts the island's server markup on the page, unhydrated, beside the live one; removed after the test. */
function showServerRender(): Locator {
  const host = document.createElement('div');
  host.innerHTML = renderToString(<Fixture label="Server render" />);
  document.body.append(host);
  onTestFinished(() => host.remove());
  return island('Server render');
}

/** The drawn cursor, which is hidden from assistive technology. */
function cursorIn(region: Locator): Locator {
  return region.getByRole('img', { name: 'Demo pointer', includeHidden: true });
}

/** The island's demo control, by the name it has now. */
function control(region: Locator, name: 'Play demo' | 'Pause demo' | 'Replay demo'): Locator {
  return region.getByRole('button', { name });
}

/** Answers `matchMedia` for `query` as if the browser matched it. */
function browserMatches(query: string, matches: boolean) {
  const original = window.matchMedia.bind(window);
  const spy = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((asked) =>
      original(asked === query ? (matches ? 'all' : 'not all') : asked),
    );
  onTestFinished(() => spy.mockRestore());
}

/** A pointer the test can switch from fine to coarse, as when a tablet's keyboard is detached. */
function switchablePointer() {
  let coarse = false;
  const list = new EventTarget();
  Object.defineProperties(list, {
    media: { value: COARSE_POINTER_QUERY },
    matches: { get: () => coarse },
  });
  const original = window.matchMedia.bind(window);
  const spy = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((asked) =>
      asked === COARSE_POINTER_QUERY ? (list as MediaQueryList) : original(asked),
    );
  onTestFinished(() => spy.mockRestore());
  return {
    toCoarse() {
      coarse = true;
      list.dispatchEvent(new Event('change'));
    },
  };
}

/** Freezes timeouts, so the player's clock moves only when a condition wait or the test advances it. */
function holdClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/**
 * Presses `target` from the keyboard, as a keyboard reader would. Under a held
 * clock a click won't do: Vitest moves fake timers on in real time while a
 * click waits for its element, so the script would type on during the press.
 * A key press acts at once.
 */
async function pressByKeyboard(target: Locator): Promise<void> {
  (target.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
}

/**
 * Moves the held clock on 10 ms at a time, letting each step's render land
 * before the next, until `field` shows `text`. The clock then stands on that
 * keystroke. A condition wait would move it 50 ms per check whether or not the
 * last keystroke had rendered yet, so on a slow host it could pass the next one.
 */
async function typedUpTo(field: Locator, text: string): Promise<void> {
  const input = field.element() as HTMLInputElement;
  const deadline = performance.now() + 5_000;
  while (input.value !== text) {
    if (performance.now() > deadline)
      throw new Error(`The field reads "${input.value}", never "${text}".`);
    await vi.advanceTimersByTimeAsync(10);
    // Two frames: the keystroke's state update commits before the next step.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  }
}

/**
 * Resolves once the browser reports `element` entering or leaving the
 * viewport. Observers are told in the order they were made, so the player's
 * own observer has heard of the change by then.
 */
function whenInViewport(element: Element, intersecting: boolean): Promise<void> {
  return new Promise((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.at(-1)?.isIntersecting !== intersecting) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(element);
  });
}

/** Resolves once the browser reports less than half of `element` in the viewport. */
function whenUnderHalfInView(element: Element): Promise<void> {
  return new Promise((resolve) => {
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry || entry.intersectionRatio >= 0.5) return;
        observer.disconnect();
        resolve();
      },
      { threshold: [0, 0.25, 0.5] },
    );
    observer.observe(element);
  });
}

/**
 * A finger on `element`'s center through Chromium's touch input: a tap, or a
 * swipe of `swipeBy` px upward, which the browser takes as a scroll, not a tap.
 */
async function touch(element: Element, swipeBy = 0) {
  const frame = window.frameElement?.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  const x = (frame?.left ?? 0) + box.left + box.width / 2;
  const y = (frame?.top ?? 0) + box.top + box.height / 2;
  const session = cdp();
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 4 && swipeBy > 0; step++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - (swipeBy * step) / 4 }],
    });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

afterEach(() => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

describe('the demo pointer player', () => {
  test('plays every step on its target and ends in the state the server renders', async () => {
    const error = vi.spyOn(console, 'error');
    const server = showServerRender();
    const live = island('Live');
    // Every chart type the island shows, recorded as it changes, so the reset to the script's
    // start counts even when a loaded machine checks after the script has moved past it.
    const shown: string[] = [];
    const observer = new MutationObserver(() => {
      const text = live.getByText(/^Chart type: /).query()?.textContent ?? null;
      if (text !== null && shown.at(-1) !== text) shown.push(text);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    try {
      await render(<Fixture label="Live" timing={STEADY} />);
      await expect.element(control(live, 'Replay demo')).toBeVisible();
    } finally {
      observer.disconnect();
    }
    // The player resets the island to the script's start before it plays, then plays to the end.
    expect(shown).toEqual([
      'Chart type: Grouped column',
      'Chart type: Line',
      'Chart type: Grouped column',
    ]);

    // The typing's commit wrote over the island's state as the click before it had left it.
    expect(seen(live)).toEqual(seen(server));
    expect(seen(live)).toEqual(view(END));
    expect(error).not.toHaveBeenCalled();
    // Each target resolves to the element a role query finds.
    const root = live.element();
    for (const target of scriptTargets(SCRIPT)) {
      const byRole = live.getByRole(target.role as 'button', { name: target.name, exact: true });
      expect(resolveTarget(root, target)).toBe(byRole.element());
    }
  });

  test('a target missing from the island stops the script with an error naming its role and name', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(<Fixture label="Misnamed" script={MISNAMED} />);
    const misnamed = island('Misnamed');
    await expect.element(control(misnamed, 'Replay demo')).toBeVisible();

    const message =
      'The demo script points at button "Stacked area", but the island has no such control. Rename the step\'s target to match the control\'s role and accessible name.';
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toBe(
      'The Misnamed demo stopped before its end, so it shows its end state.',
    );
    expect(String(error.mock.calls[0]?.[1])).toBe(`DemoTargetError: ${message}`);
    expect(seen(misnamed)).toEqual(view(END));
    expect(() =>
      resolveTarget(misnamed.element(), { role: 'button', name: /^(Line|Grouped column)$/ }),
    ).toThrow(
      'The demo script points at button /^(Line|Grouped column)$/, which matches 2 controls in the island. Give the target a name only one of them has.',
    );
  });

  test('a redraw that never comes stops the script at its deadline with an error naming the step', async () => {
    holdClock();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await render(<Fixture label="Undrawn" timing={SHORT_SETTLE} neverDrawn />);
    const undrawn = island('Undrawn');
    await expect.element(undrawn.getByText(`Chart type: ${END.chartType}`)).toBeVisible();
    await vi.advanceTimersByTimeAsync(1000);
    await expect.element(control(undrawn, 'Replay demo')).toBeVisible();

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toBe(
      'The Undrawn demo stopped before its end, so it shows its end state.',
    );
    expect(String(error.mock.calls[0]?.[1])).toBe(
      "DemoSettleError: Step 2's settle waited 1000 ms and the island's settle() never resolved. Make it resolve once the chart has redrawn, as a mount's whenDrawn() does.",
    );
    expect(seen(undrawn)).toEqual(view(END));
  });

  test('a control the island redraws while the pointer travels to it still takes the click', async () => {
    const error = vi.spyOn(console, 'error');
    await render(<Fixture label="Redrawn" redrawEachFrame />);
    const redrawn = island('Redrawn');
    await expect.element(control(redrawn, 'Replay demo')).toBeVisible();

    expect(seen(redrawn)).toEqual(view(END));
    expect(error).not.toHaveBeenCalled();
  });

  test('a new script array and timing on every render neither restart nor replay the demo', async () => {
    holdClock();
    await render(<Fixture label="Fresh" timing={TYPING} fresh />);
    const fresh = island('Fresh');
    // Every scripted step re-renders the island; the script carries on through them, typing as it goes.
    await typedUpTo(fresh.getByRole('textbox', { name: 'Title' }), 'R');
    expect(seen(fresh)).toEqual(view(FIRST_LETTER));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(fresh, 'Replay demo')).toBeVisible();
    expect(seen(fresh)).toEqual(view(END));

    await userEvent.click(fresh.getByRole('button', { name: 'Line' }));
    await expect.element(fresh.getByText('Chart type: Line')).toBeVisible();
    await expect.element(control(fresh, 'Replay demo')).toBeVisible();
    expect(seen(fresh)).toEqual(view({ ...END, chartType: 'Line' }));
  });

  test('a pointer switching mid-play shows the end state and the demo never plays by itself again', async () => {
    holdClock();
    const pointer = switchablePointer();
    await render(<Fixture label="Switched" timing={TYPING} />);
    const switched = island('Switched');
    await expect.element(switched.getByRole('textbox', { name: 'Title' })).toHaveValue('R');

    pointer.toCoarse();
    await expect.element(control(switched, 'Replay demo')).toBeVisible();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(switched)).toEqual(view(END));
    expect(cursorIn(switched).query()).toBeNull();
    await expect.element(control(switched, 'Replay demo')).toBeVisible();
  });

  test("the reader's press mid-script stops it for good, and the island and control stay theirs", async () => {
    holdClock();
    await render(<Fixture label="Pressed" timing={TYPING} />);
    const pressed = island('Pressed');
    const field = pressed.getByRole('textbox', { name: 'Title' });
    await typedUpTo(field, 'R');

    await pressByKeyboard(pressed.getByRole('button', { name: 'Line' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(pressed)).toEqual(view({ ...FIRST_LETTER, chartType: 'Line' }));
    await expect.element(control(pressed, 'Replay demo')).toBeVisible();
    await expect.element(cursorIn(pressed)).not.toBeVisible();

    await userEvent.click(pressed.getByRole('button', { name: 'Download PNG' }));
    await expect.element(pressed.getByText('Downloads: 1')).toBeVisible();
    await userEvent.click(control(pressed, 'Replay demo'));
    await expect.element(field).toHaveValue('R');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(pressed, 'Replay demo')).toBeVisible();
    expect(seen(pressed)).toEqual(view(END, 1));
  });

  test('a finger swiping across the island scrolls past without stopping it; a tap stops it', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Fixture label="Swiped" timing={TYPING} />);
    const swiped = island('Swiped');
    await userEvent.click(control(swiped, 'Play demo'));
    const field = swiped.getByRole('textbox', { name: 'Title' });
    await typedUpTo(field, 'R');

    await touch(swiped.getByRole('button', { name: 'Line' }).element(), 80);
    await vi.advanceTimersByTimeAsync(200);
    await expect.element(field).toHaveValue('Re');
    await expect.element(control(swiped, 'Pause demo')).toBeVisible();

    await touch(swiped.getByRole('button', { name: 'Line' }).element());
    await expect.element(control(swiped, 'Replay demo')).toBeVisible();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(swiped)).toEqual(view({ ...FIRST_LETTER, chartType: 'Line', draft: 'Re' }));
  });

  test('under reduced motion there is no cursor or control and the end state shows at once', async () => {
    browserMatches('(prefers-reduced-motion: no-preference)', false);
    await render(<Fixture label="Reduced" />);
    const reduced = island('Reduced');
    expect(seen(reduced)).toEqual(view(END));
    // Give the motion path every chance it would have had: GSAP loaded and a frame rendered.
    await loadMotionTools();
    await new Promise(requestAnimationFrame);

    expect(cursorIn(reduced).query()).toBeNull();
    expect(reduced.getByRole('button', { name: /demo$/ }).query()).toBeNull();
    expect(seen(reduced)).toEqual(view(END));
  });

  test('an island off screen, or less than half in view, waits in its start state until half of it shows', async () => {
    await render(
      <>
        <Fixture label="Above" />
        {/* A 40px window onto the island: on screen, but well under half of it. */}
        <section aria-label="Peek" style={{ height: '40px', overflow: 'hidden' }}>
          <Fixture label="Peeking" />
        </section>
        <div style={{ height: '3000px' }} />
        <Fixture label="Below" />
      </>,
    );
    const below = island('Below');
    const peeking = island('Peeking');
    // Above playing to its end is the time the other two had to start, had they been allowed.
    await expect.element(control(island('Above'), 'Replay demo')).toBeVisible();
    for (const waiting of [below, peeking]) {
      expect(seen(waiting)).toEqual(view(START));
      await expect.element(cursorIn(waiting)).not.toBeVisible();
    }

    below.element().scrollIntoView({ block: 'center' });
    await expect.element(control(below, 'Replay demo')).toBeVisible();
    expect(seen(below)).toEqual(view(END));
    expect(seen(peeking)).toEqual(view(START));

    window.scrollTo(0, 0);
    const peek = page.getByRole('region', { name: 'Peek' }).element() as HTMLElement;
    peek.style.height = 'auto';
    await expect.element(control(peeking, 'Replay demo')).toBeVisible();
    expect(seen(peeking)).toEqual(view(END));
  });

  test("an island waits for its section's entrance: revealed and its transition ended", async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    const styles = document.createElement('style');
    styles.textContent = `
      [data-reveal]:not([data-revealed]) [data-test-entering] { opacity: 0.2; }
      [data-test-entering] { transition: opacity 600ms linear; }
    `;
    document.head.append(styles);
    onTestFinished(() => {
      document.documentElement.removeAttribute('data-motion-ready');
      styles.remove();
    });
    await render(
      <>
        <Fixture label="First" />
        <section aria-label="Entrance" data-reveal>
          <div data-test-entering>
            <Fixture label="Entering" />
          </div>
        </section>
      </>,
    );
    const entering = island('Entering');
    // First playing to its end is the time Entering had to start, had it been allowed.
    await expect.element(control(island('First'), 'Replay demo')).toBeVisible();
    expect(seen(entering)).toEqual(view(START));

    let atTransitionEnd: ReturnType<typeof seen> | null = null;
    const frame = entering.element().parentElement as HTMLElement;
    frame.addEventListener('transitionend', () => {
      atTransitionEnd = seen(entering);
    });
    page.getByRole('region', { name: 'Entrance' }).element().setAttribute('data-revealed', 'true');
    await expect.element(control(entering, 'Replay demo')).toBeVisible();

    expect(atTransitionEnd).toEqual(view(START));
    expect(seen(entering)).toEqual(view(END));
  });

  test('an island waiting on an entrance plays once the reveal gate is dropped without a reveal', async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    await render(
      <>
        <Fixture label="First" />
        <section aria-label="Gated" data-reveal>
          <Fixture label="Gated island" />
        </section>
      </>,
    );
    const gated = island('Gated island');
    // First playing to its end is the time the gated island had to start, had it been allowed.
    await expect.element(control(island('First'), 'Replay demo')).toBeVisible();
    expect(seen(gated)).toEqual(view(START));

    // What the reveal gate does when the reveal module never loads, or reduced motion turns on.
    document.documentElement.removeAttribute('data-motion-ready');
    await expect.element(control(gated, 'Replay demo')).toBeVisible();
    expect(seen(gated)).toEqual(view(END));
  });

  test('a script holds while less than half its island is in view and continues when it is back', async () => {
    holdClock();
    await render(
      <>
        <Fixture label="Scrolled" timing={TYPING} />
        <div style={{ height: '3000px' }} />
      </>,
    );
    const scrolled = island('Scrolled');
    await typedUpTo(scrolled.getByRole('textbox', { name: 'Title' }), 'R');

    // A sliver of the island stays on screen: in view, but well under half of it.
    const element = scrolled.element();
    const under = whenUnderHalfInView(element);
    window.scrollTo(0, element.getBoundingClientRect().bottom + window.scrollY - 24);
    await under;
    expect(element.getBoundingClientRect().bottom).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(scrolled)).toEqual(view(FIRST_LETTER));

    const back = whenInViewport(element, true);
    window.scrollTo(0, 0);
    await back;
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(scrolled, 'Replay demo')).toBeVisible();
    expect(seen(scrolled)).toEqual(view(END));
  });

  test('a script holds while the tab is hidden and continues when it is shown again', async () => {
    holdClock();
    await render(<Fixture label="Backgrounded" timing={TYPING} />);
    const backgrounded = island('Backgrounded');
    await typedUpTo(backgrounded.getByRole('textbox', { name: 'Title' }), 'R');

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(backgrounded)).toEqual(view(FIRST_LETTER));

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(backgrounded, 'Replay demo')).toBeVisible();
    expect(seen(backgrounded)).toEqual(view(END));
  });

  test('playback follows no link and starts no download, while the controls still react', async () => {
    const linkClicks: { link: string; prevented: boolean }[] = [];
    const record = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (link)
        linkClicks.push({ link: link.textContent ?? '', prevented: event.defaultPrevented });
    };
    document.addEventListener('click', record);
    onTestFinished(() => document.removeEventListener('click', record));
    const hashBefore = window.location.hash;
    await render(<Fixture label="Links" />);
    const links = island('Links');
    await expect.element(control(links, 'Replay demo')).toBeVisible();

    expect(linkClicks).toEqual([
      { link: 'Open the editor', prevented: true },
      { link: 'Download CSV', prevented: true },
    ]);
    expect(window.location.hash).toBe(hashBefore);
    expect(seen(links)).toEqual(view(END));
    // A reader's own click on the same button downloads.
    await userEvent.click(links.getByRole('button', { name: 'Download PNG' }));
    await expect.element(links.getByText('Downloads: 1')).toBeVisible();
    expect(seen(links)).toEqual(view(END, 1));
  });

  test('a play leaves focus and the page scroll where they were', async () => {
    await render(
      <>
        <button type="button">Outside</button>
        <Fixture label="Still page" />
        <div style={{ height: '3000px' }} />
      </>,
    );
    const outside = page.getByRole('button', { name: 'Outside' }).element() as HTMLButtonElement;
    outside.focus();
    window.scrollTo(0, 24);
    const scrollBefore = window.scrollY;
    expect(scrollBefore).toBe(24);
    const region = island('Still page');
    await expect.element(control(region, 'Replay demo')).toBeVisible();

    expect(seen(region)).toEqual(view(END));
    expect(document.activeElement).toBe(outside);
    expect(window.scrollY).toBe(scrollBefore);
  });

  test('Pause holds the script where it is and Play continues it from there', async () => {
    holdClock();
    await render(<Fixture label="Paused" timing={TYPING} />);
    const paused = island('Paused');
    const field = paused.getByRole('textbox', { name: 'Title' });
    await typedUpTo(field, 'R');

    await pressByKeyboard(control(paused, 'Pause demo'));
    await expect.element(control(paused, 'Play demo')).toBeVisible();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(paused)).toEqual(view(FIRST_LETTER));

    await userEvent.click(control(paused, 'Play demo'));
    await expect.element(control(paused, 'Pause demo')).toBeVisible();
    await expect.element(field).toHaveValue('Re');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(control(paused, 'Replay demo')).toBeVisible();
    expect(seen(paused)).toEqual(view(END));
  });

  test("Replay puts the island back at the script's start and plays it again", async () => {
    await render(<Fixture label="Replayed" timing={STEADY} />);
    const replayed = island('Replayed');
    const replay = control(replayed, 'Replay demo');
    await expect.element(replay).toBeVisible();
    const field = replayed.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Mine');
    await userEvent.keyboard('{Enter}');
    await expect.element(replayed.getByRole('heading', { name: 'Mine' })).toBeVisible();

    await userEvent.click(replay);
    await expect.element(replayed.getByRole('heading', { name: START.title })).toBeVisible();
    await expect.element(replayed.getByText(`Chart type: ${START.chartType}`)).toBeVisible();
    await expect.element(replay).toBeVisible();
    expect(seen(replayed)).toEqual(view(END));
  });

  test('on a coarse pointer the end state shows, and Play runs the beats without a cursor', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    await render(<Fixture label="Touch" timing={STEADY} />);
    const touchIsland = island('Touch');
    const play = control(touchIsland, 'Play demo');
    await expect.element(play).toBeVisible();
    expect(seen(touchIsland)).toEqual(view(END));
    expect(cursorIn(touchIsland).query()).toBeNull();

    await userEvent.click(play);
    await expect.element(touchIsland.getByText(`Chart type: ${START.chartType}`)).toBeVisible();
    await expect.element(control(touchIsland, 'Replay demo')).toBeVisible();
    expect(seen(touchIsland)).toEqual(view(END));
    expect(cursorIn(touchIsland).query()).toBeNull();
  });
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
  const player = useDemoPointer(rootRef, KNOB_SCRIPT, handlers, { timing: STEADY, label });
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

/** One frame of the knob island as the player draws it. */
type KnobFrame = {
  ring: { x: number; y: number; opacity: number } | null;
  knob: { left: number; pressed: boolean };
  tip: number;
};

/** Reads the knob island in `region` every frame until `until` shows, then returns the frames. */
async function framesUntil(region: Locator, until: Locator): Promise<KnobFrame[]> {
  const frames: KnobFrame[] = [];
  const root = region.element();
  const ring = root.querySelector('.demo-pointer-ring') as HTMLElement;
  const cursor = cursorIn(region).element().parentElement as HTMLElement;
  const knob = region.getByRole('slider', { name: 'Width' }).element();
  let reading = true;
  const read = () => {
    if (!reading) return;
    const style = getComputedStyle(ring);
    const box = ring.getBoundingClientRect();
    const opacity = style.visibility === 'visible' ? Number(style.opacity) : 0;
    frames.push({
      ring:
        opacity > 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2, opacity } : null,
      knob: {
        left: knob.getBoundingClientRect().left,
        pressed: knob.hasAttribute(PRESSED_ATTRIBUTE),
      },
      tip: cursor.getBoundingClientRect().left,
    });
    requestAnimationFrame(read);
  };
  requestAnimationFrame(read);
  await expect.element(until).toBeVisible();
  reading = false;
  return frames;
}

/** True when the point lies inside `box`. */
function inside(point: { x: number; y: number }, box: DOMRect): boolean {
  return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}

describe('the pointer press and drag', () => {
  test('each press sends a ring out from where the pointer pressed, fading as it spreads', async () => {
    await render(<KnobFixture label="Rings" />);
    const rings = island('Rings');
    const nudge = rings.getByRole('button', { name: 'Nudge' }).element().getBoundingClientRect();
    const knobStart = rings
      .getByRole('slider', { name: 'Width' })
      .element()
      .getBoundingClientRect();
    const frames = await framesUntil(rings, control(rings, 'Replay demo'));
    await expect.element(rings.getByText('Nudged: yes')).toBeVisible();

    const seen = frames.flatMap((frame) => (frame.ring ? [frame.ring] : []));
    const onNudge = seen.filter((ring) => inside(ring, nudge));
    // The drag's press is on the knob where it stood before the drag moved it.
    const onKnob = seen.filter((ring) => inside(ring, knobStart));
    expect({ onNudge: onNudge.length > 0, onKnob: onKnob.length > 0 }).toEqual({
      onNudge: true,
      onKnob: true,
    });
    expect(onNudge.length + onKnob.length).toBe(seen.length);
    for (const burst of [onNudge, onKnob]) {
      expect((burst[0]?.opacity ?? 0) > (burst.at(-1)?.opacity ?? 1)).toBe(true);
    }
    // Spent by the end of the script.
    expect(
      Number(
        getComputedStyle(rings.element().querySelector('.demo-pointer-ring') as HTMLElement)
          .opacity,
      ),
    ).toBe(0);
  });

  test('a drag holds the press and moves the control with the pointer to where it lets go', async () => {
    await render(<KnobFixture label="Drags" />);
    const drags = island('Drags');
    const knob = drags.getByRole('slider', { name: 'Width' });
    const from = knob.element().getBoundingClientRect().left;
    const frames = await framesUntil(drags, control(drags, 'Replay demo'));

    const held = frames.filter((frame) => frame.knob.pressed);
    const lefts = [...new Set(held.map((frame) => Math.round(frame.knob.left - from)))];
    // The knob glides rightward through places between, and ends the full distance on.
    expect(lefts.length).toBeGreaterThan(3);
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    expect(Math.max(...lefts)).toBeLessThanOrEqual(KNOB_DRAG);
    expect(Math.round((frames.at(-1)?.knob.left ?? 0) - from)).toBe(KNOB_DRAG);
    // The pointer moves with it: the arrow's tip keeps the same place on the knob.
    const grips = held.map((frame) => frame.tip - frame.knob.left);
    expect(Math.max(...grips) - Math.min(...grips)).toBeLessThan(2);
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
