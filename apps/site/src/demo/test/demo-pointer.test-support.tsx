/**
 * Shared fixtures for the demo pointer player's browser tests: the fixture island, its scripts and timings,
 * readers for what it shows, a switchable pointer, viewport and touch helpers, and the chapter and analytics helpers.
 */

import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import {
  COARSE_POINTER_QUERY,
  click,
  type DemoCaption,
  type DemoCheckpoint,
  DemoControl,
  type DemoFile,
  type DemoHandlers,
  type DemoPlayer,
  DemoPointer,
  type DemoScript,
  type DemoStep,
  type DemoTiming,
  PRESSED_ATTRIBUTE,
  settle,
  type,
  useDemo,
} from '..';

/** The island's state: what the server renders (the script's end) and where the script starts. */
export type IslandState = {
  chartType: string;
  title: string;
  draft: string;
  saved: string;
};

export const END: IslandState = {
  chartType: 'Grouped column',
  title: 'Revenue by quarter',
  draft: 'Revenue by quarter',
  saved: 'Saved demo.png',
};

export const START: IslandState = {
  chartType: 'Line',
  title: 'Draft title',
  draft: 'Draft title',
  saved: '',
};

/** Where the script is after its first click, with "R" typed. */
export const FIRST_LETTER: IslandState = { ...START, chartType: END.chartType, draft: 'R' };

export const SCRIPT: readonly DemoStep[] = [
  click({ role: 'button', name: 'Grouped column' }),
  settle(),
  type({ role: 'textbox', name: 'Title' }, 'Revenue by quarter'),
  click({ role: 'link', name: 'Open the editor' }),
  click({ role: 'link', name: 'Download CSV' }),
  click({ role: 'button', name: 'Download PNG' }),
];

export const MISNAMED: readonly DemoStep[] = [
  click({ role: 'button', name: 'Grouped column' }),
  click({ role: 'button', name: 'Stacked area' }),
];

/** Quick, for tests that only need the script played through. */
export const FAST: Partial<DemoTiming> = { moveMs: 30, pressMs: 10, perCharacterMs: 5 };

/** Slow enough travel that a condition wait sees the start state before the first click lands. */
export const STEADY: Partial<DemoTiming> = { moveMs: 150, pressMs: 20, perCharacterMs: 5 };

/** Typing slow enough, on a frozen clock, to stop or pause between two characters. */
export const TYPING: Partial<DemoTiming> = { moveMs: 30, pressMs: 10, perCharacterMs: 200 };

export type FixtureHandlers = DemoHandlers & {
  applyCheckpoint?: (checkpoint: DemoCheckpoint) => Promise<void>;
};

export type FixtureProps = {
  id?: string;
  label: string;
  script?: DemoScript;
  autoplay?: boolean;
  trace?: string[];
  checkpoints?: DemoCheckpoint[];
  checkpointFailure?: { checkpoint: DemoCheckpoint; error: Error; redraw?: 'replace' | 'remove' };
  pasteFailure?: () => Error | undefined;
  checkpointWait?: (checkpoint: DemoCheckpoint) => Promise<void>;
  noCheckpoint?: boolean;
  noTransfers?: boolean;
  transfers?: { kind: string; payload: string | DemoFile; pressed: boolean; arrived: boolean }[];
  connect?: (player: DemoPlayer) => void;
  timing?: Partial<DemoTiming>;
  /** Hands the player a new script array and timing object on every render. */
  fresh?: boolean;
  /** Redraws the Download PNG button as a new element on every frame. */
  redrawEachFrame?: boolean;
  /** A whenDrawn that never resolves. */
  neverDrawn?: boolean;
  docked?: boolean | null;
  nullStage?: boolean;
  wholeIsland?: boolean;
  onCaption?: (caption: DemoCaption | null) => void;
  drawPointer?: boolean;
};

/** A landing island in miniature, wired to the player as a section would be. */
export function Fixture({
  label,
  id,
  script = SCRIPT,
  timing = FAST,
  fresh,
  redrawEachFrame,
  neverDrawn,
  autoplay,
  trace,
  checkpoints,
  checkpointWait,
  checkpointFailure,
  pasteFailure,
  noCheckpoint,
  noTransfers,
  transfers,
  connect,
  docked,
  nullStage,
  wholeIsland,
  onCaption,
  drawPointer = true,
}: FixtureProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<IslandState>(END);
  const [downloads, setDownloads] = useState(0);
  const [frame, setFrame] = useState(0);
  const [hideTitle, setHideTitle] = useState(false);
  const [redraws, setRedraws] = useState(0);
  const update = (change: Partial<IslandState>) => setState((before) => ({ ...before, ...change }));
  useEffect(() => {
    if (!redrawEachFrame) return;
    let request = requestAnimationFrame(function next() {
      setFrame((count) => count + 1);
      request = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(request);
  }, [redrawEachFrame]);
  const recordTransfer = (kind: string, element: HTMLElement, payload: string | DemoFile) => {
    const cursor = rootRef.current?.querySelector('[aria-label="Demo pointer"]')?.parentElement;
    const box = cursor?.getBoundingClientRect();
    transfers?.push({
      kind,
      payload,
      pressed: element.hasAttribute(PRESSED_ATTRIBUTE),
      arrived: box ? inside({ x: box.left, y: box.top }, element.getBoundingClientRect()) : false,
    });
  };
  const handlers: FixtureHandlers = {
    applyCheckpoint: noCheckpoint
      ? undefined
      : async (checkpoint) => {
          checkpoints?.push(checkpoint);
          if (checkpointFailure?.checkpoint === checkpoint) {
            if (checkpointFailure.redraw) {
              flushSync(() => {
                setFrame((before) => before + 1);
                setHideTitle(checkpointFailure.redraw === 'remove');
              });
              await new Promise(requestAnimationFrame);
            }
            throw checkpointFailure.error;
          }
          const ui = checkpoint.ui;
          setState({
            chartType: ui?.chartType ?? START.chartType,
            title: ui?.title ?? START.title,
            draft: ui?.draft ?? START.draft,
            saved: ui?.saved ?? START.saved,
          });
          setRedraws((count) => count + 1);
          await checkpointWait?.(checkpoint);
        },
    reset: () => {
      trace?.push('reset');
      setState(START);
    },
    showEnd: () => setState(END),
    // Not a functional update: it writes over the island's whole state as this render saw it.
    type: ({ text, complete }) => {
      trace?.push(`type:${text}`);
      setState({ ...state, draft: text, ...(complete ? { title: text } : {}) });
    },
    paste: noTransfers
      ? undefined
      : ({ element, text }) => {
          const failure = pasteFailure?.();
          if (failure) throw failure;
          recordTransfer('paste', element, text);
          trace?.push(`paste:${text}`);
          update({ title: text, draft: text });
        },
    drop: noTransfers
      ? undefined
      : ({ element, file }) => {
          recordTransfer('drop', element, file);
          trace?.push(`drop:${JSON.stringify(file)}`);
          update({ saved: file.name });
        },
    drag: trace
      ? ({ x, y, complete }) => {
          trace.push(`drag:${x},${y},${complete}`);
          update({ saved: `${x},${y}` });
        }
      : undefined,
    settle: () =>
      neverDrawn ? new Promise(() => {}) : new Promise((resolve) => requestAnimationFrame(resolve)),
  };
  const player = useDemo(rootRef, fresh ? script.slice() : script, handlers, {
    id,
    autoplay,
    timing: fresh ? { ...timing } : timing,
    label,
    dock: docked === undefined ? undefined : { docked, stageRef, wholeIsland },
  });
  useLayoutEffect(() => {
    connect?.(player);
  });
  useEffect(() => {
    const root = rootRef.current;
    const record = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (link) trace?.push(link.hasAttribute('download') ? 'click:csv' : 'click:editor');
    };
    root?.addEventListener('click', record);
    return () => root?.removeEventListener('click', record);
  }, [trace]);
  useLayoutEffect(() => {
    onCaption?.(player.caption);
  }, [player.caption, onCaption]);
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
          onClick={() => {
            trace?.push(`click:${chartType}`);
            update({ chartType });
          }}
        >
          {chartType}
        </button>
      ))}
      {!hideTitle && (
        <label>
          Title
          <input
            key={checkpointFailure?.redraw ? frame : 'title'}
            value={state.draft}
            onChange={(event) => update({ draft: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') update({ title: state.draft });
            }}
          />
        </label>
      )}
      <a href="#editor">Open the editor</a>
      <a href="data:text/csv,quarter%2Crevenue" download="demo.csv">
        Download CSV
      </a>
      <button
        key={redrawEachFrame ? frame : 'download'}
        type="button"
        onClick={() => {
          trace?.push('click:png');
          update({ saved: 'Saved demo.png' });
          if (!player.playing) setDownloads((count) => count + 1);
        }}
      >
        Download PNG
      </button>
      <p>Activity: {state.saved || 'none'}</p>
      <p>Downloads: {downloads}</p>
      <p>Status: {player.status}</p>
      <p>Chapter: {player.chapterIndex}</p>
      <p>Redraws: {redraws}</p>
      {player.chapters.map((entry, index) => (
        <button
          key={entry.caption}
          type="button"
          data-demo-control
          onClick={() => {
            void player.seek(index);
          }}
        >
          {entry.caption}
        </button>
      ))}
      <p>Player: {player.status}</p>
      <output aria-label="Caption">{JSON.stringify(player.caption)}</output>
      <p>Docked: {String(player.docked)}</p>
      {docked !== undefined && !nullStage && (
        <section ref={stageRef} aria-label="Stage" style={{ marginTop: 1000, height: 180 }}>
          Chart stage
        </section>
      )}
      {drawPointer && <DemoPointer player={player} />}
      <DemoControl player={player} />
    </section>
  );
}

/** The island named `label`. */
export function island(label: string): Locator {
  return page.getByRole('region', { name: label });
}

/** What a reader sees in an island: its title, chart type, field, activity line and download count. */
export function seen(region: Locator) {
  const field = region.getByRole('textbox', { name: 'Title' }).query();
  return {
    title: region.getByRole('heading').element().textContent,
    chartType: region.getByText(/^Chart type:/).element().textContent,
    field: field instanceof HTMLInputElement ? field.value : null,
    activity: region.getByText(/^Activity:/).element().textContent,
    downloads: region.getByText(/^Downloads:/).element().textContent,
  };
}

/** What `seen` reads for an island in `state` with `downloads` real downloads. */
export function view(state: IslandState, downloads = 0): ReturnType<typeof seen> {
  return {
    title: state.title,
    chartType: `Chart type: ${state.chartType}`,
    field: state.draft,
    activity: `Activity: ${state.saved || 'none'}`,
    downloads: `Downloads: ${downloads}`,
  };
}

/** The drawn cursor, which is hidden from assistive technology. */
export function cursorIn(region: Locator): Locator {
  return region.getByRole('img', { name: 'Demo pointer', includeHidden: true });
}

/** The island's demo control, by the name it has now. */
export function control(
  region: Locator,
  name: 'Play demo' | 'Pause demo' | 'Replay demo',
): Locator {
  return region.getByRole('button', { name });
}

/** Answers `matchMedia` for `query` as if the browser matched it. */
export function browserMatches(query: string, matches: boolean) {
  const original = window.matchMedia.bind(window);
  const spy = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((asked) =>
      original(asked === query ? (matches ? 'all' : 'not all') : asked),
    );
  onTestFinished(() => spy.mockRestore());
}

/** A pointer the test can switch from fine to coarse, as when a tablet's keyboard is detached. */
export function switchablePointer(initialCoarse = false) {
  let coarse = initialCoarse;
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
    toFine() {
      coarse = false;
      list.dispatchEvent(new Event('change'));
    },
    toCoarse() {
      coarse = true;
      list.dispatchEvent(new Event('change'));
    },
  };
}

/**
 * Presses `target` from the keyboard, as a keyboard reader would. Under a held
 * clock a click won't do: Vitest moves fake timers on in real time while a
 * click waits for its element, so the script would type on during the press.
 * A key press acts at once.
 */
export async function pressByKeyboard(target: Locator): Promise<void> {
  (target.element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
}

/**
 * Moves the held clock on 10 ms at a time, letting each step's render land
 * before the next, until `field` shows `text`. The clock then stands on that
 * keystroke. A condition wait would move it 50 ms per check whether or not the
 * last keystroke had rendered yet, so on a slow host it could pass the next one.
 */
export async function typedUpTo(field: Locator, text: string): Promise<void> {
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
export function whenInViewport(element: Element, intersecting: boolean): Promise<void> {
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
export function whenUnderHalfInView(element: Element): Promise<void> {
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

/** A caption read from the hook's public result, as an island would render it. */
export function captionIn(region: Locator): Locator {
  return region.getByRole('status', { name: 'Caption' });
}

/** True when the point lies inside `box`. */
export function inside(point: { x: number; y: number }, box: DOMRect): boolean {
  return point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
}
