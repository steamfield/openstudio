/**
 * The demo pointer player in Chromium, driving a small fixture island the way
 * a landing section uses it: a chart-type toggle, a title field the island
 * owns, a link into the editor, a download link, a download button, and a
 * fake `whenDrawn`. GSAP, the clock and the island run for real; tests that
 * need the script held mid-step freeze timeouts (the player's clock) and let
 * the condition waits advance them. Reduced motion and a coarse pointer are
 * browser preferences, so `matchMedia` answers for them.
 */
import { type RefObject, useRef, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { loadMotionTools } from '../../../scripts/motion/register';
import {
  COARSE_POINTER_QUERY,
  click,
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  type DemoStep,
  type DemoTiming,
  resolveTarget,
  scriptTargets,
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

type FixtureProps = { label: string; script?: readonly DemoStep[]; timing?: Partial<DemoTiming> };

/** A landing island in miniature, wired to the player as a section would be. */
function Fixture({ label, script = SCRIPT, timing = FAST }: FixtureProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<IslandState>(END);
  const [downloads, setDownloads] = useState(0);
  const update = (change: Partial<IslandState>) => setState((before) => ({ ...before, ...change }));
  const handlers: DemoHandlers = {
    reset: () => setState(START),
    showEnd: () => setState(END),
    type: ({ text, complete }) => update(complete ? { draft: text, title: text } : { draft: text }),
    // The island's mount resolves whenDrawn once the chart has painted.
    settle: () => new Promise((resolve) => requestAnimationFrame(resolve)),
  };
  const player = useDemoPointer(rootRef, script, handlers, { timing, label });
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

/** Freezes timeouts, so the player's clock moves only when a condition wait or the test advances it. */
function holdClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});

describe('the demo pointer player', () => {
  test('plays every step on its target and ends in the state the server renders', async () => {
    const error = vi.spyOn(console, 'error');
    const server = showServerRender();
    await render(<Fixture label="Live" timing={STEADY} />);
    const live = island('Live');
    // The player resets the island to the script's start before it plays.
    await expect.element(live.getByText('Chart type: Line')).toBeVisible();
    await expect.element(live.getByRole('button', { name: 'Replay demo' })).toBeVisible();

    expect(seen(live)).toEqual(seen(server));
    expect(seen(live)).toEqual({
      title: END.title,
      chartType: `Chart type: ${END.chartType}`,
      field: END.draft,
      activity: 'Activity: Saved demo.png',
      downloads: 'Downloads: 0',
    });
    expect(error).not.toHaveBeenCalled();
    // Each target resolves to the element Testing Library's role query finds.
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
    await expect.element(misnamed.getByRole('button', { name: 'Replay demo' })).toBeVisible();

    const message =
      'The demo script points at button "Stacked area", but the island has no such control. Rename the step\'s target to match the control\'s role and accessible name.';
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toBe(
      'The Misnamed demo stopped before its end, so it shows its end state.',
    );
    expect(String(error.mock.calls[0]?.[1])).toBe(`DemoTargetError: ${message}`);
    expect(seen(misnamed).chartType).toBe(`Chart type: ${END.chartType}`);
    expect(seen(misnamed).title).toBe(END.title);
    expect(() =>
      resolveTarget(misnamed.element(), { role: 'button', name: /^(Line|Grouped column)$/ }),
    ).toThrow(
      'The demo script points at button /^(Line|Grouped column)$/, which matches 2 controls in the island. Give the target a name only one of them has.',
    );
  });

  test("the reader's press mid-script stops it for good, and the island and control stay theirs", async () => {
    holdClock();
    await render(<Fixture label="Pressed" timing={TYPING} />);
    const pressed = island('Pressed');
    const field = pressed.getByRole('textbox', { name: 'Title' });
    await expect.element(field).toHaveValue('R');

    await userEvent.click(pressed.getByRole('button', { name: 'Line' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(pressed)).toEqual({
      title: START.title,
      chartType: 'Chart type: Line',
      field: 'R',
      activity: 'Activity: none',
      downloads: 'Downloads: 0',
    });
    await expect.element(pressed.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    await expect.element(cursorIn(pressed)).not.toBeVisible();

    await userEvent.click(pressed.getByRole('button', { name: 'Download PNG' }));
    await expect.element(pressed.getByText('Downloads: 1')).toBeVisible();
    await userEvent.click(pressed.getByRole('button', { name: 'Replay demo' }));
    await expect.element(field).toHaveValue('R');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(field).toHaveValue(END.draft);
    await expect.element(pressed.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(seen(pressed).chartType).toBe(`Chart type: ${END.chartType}`);
  });

  test('under reduced motion there is no cursor or control and the end state shows at once', async () => {
    browserMatches('(prefers-reduced-motion: no-preference)', false);
    await render(<Fixture label="Reduced" />);
    const reduced = island('Reduced');
    expect(seen(reduced).title).toBe(END.title);
    // Give the motion path every chance it would have had: GSAP loaded and a frame rendered.
    await loadMotionTools();
    await new Promise(requestAnimationFrame);

    expect(cursorIn(reduced).query()).toBeNull();
    expect(reduced.getByRole('button', { name: /demo$/ }).query()).toBeNull();
    expect(seen(reduced)).toEqual({
      title: END.title,
      chartType: `Chart type: ${END.chartType}`,
      field: END.draft,
      activity: 'Activity: Saved demo.png',
      downloads: 'Downloads: 0',
    });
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
    await expect
      .element(island('Above').getByRole('button', { name: 'Replay demo' }))
      .toBeVisible();
    for (const waiting of [below, peeking]) {
      expect(seen(waiting).chartType).toBe(`Chart type: ${START.chartType}`);
      expect(seen(waiting).field).toBe(START.draft);
      await expect.element(cursorIn(waiting)).not.toBeVisible();
    }

    below.element().scrollIntoView({ block: 'center' });
    await expect.element(below.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(seen(below).field).toBe(END.draft);
    expect(seen(peeking).field).toBe(START.draft);

    window.scrollTo(0, 0);
    const peek = page.getByRole('region', { name: 'Peek' }).element() as HTMLElement;
    peek.style.height = 'auto';
    await expect.element(peeking.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(seen(peeking).field).toBe(END.draft);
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
    await expect.element(links.getByRole('button', { name: 'Replay demo' })).toBeVisible();

    expect(linkClicks).toEqual([
      { link: 'Open the editor', prevented: true },
      { link: 'Download CSV', prevented: true },
    ]);
    expect(window.location.hash).toBe(hashBefore);
    expect(seen(links).activity).toBe('Activity: Saved demo.png');
    expect(seen(links).downloads).toBe('Downloads: 0');
    // A reader's own click on the same button downloads.
    await userEvent.click(links.getByRole('button', { name: 'Download PNG' }));
    await expect.element(links.getByText('Downloads: 1')).toBeVisible();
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
    await expect.element(region.getByRole('button', { name: 'Replay demo' })).toBeVisible();

    expect(seen(region).field).toBe(END.draft);
    expect(document.activeElement).toBe(outside);
    expect(window.scrollY).toBe(scrollBefore);
  });

  test('Pause holds the script where it is and Play continues it from there', async () => {
    holdClock();
    await render(<Fixture label="Paused" timing={TYPING} />);
    const paused = island('Paused');
    const field = paused.getByRole('textbox', { name: 'Title' });
    await expect.element(field).toHaveValue('R');

    await userEvent.click(paused.getByRole('button', { name: 'Pause demo' }));
    await expect.element(paused.getByRole('button', { name: 'Play demo' })).toBeVisible();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen(paused).field).toBe('R');
    expect(seen(paused).title).toBe(START.title);

    await userEvent.click(paused.getByRole('button', { name: 'Play demo' }));
    await expect.element(paused.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    await expect.element(field).toHaveValue('Re');
    await vi.advanceTimersByTimeAsync(10_000);
    await expect.element(paused.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(seen(paused).title).toBe(END.title);
  });

  test("Replay puts the island back at the script's start and plays it again", async () => {
    await render(<Fixture label="Replayed" timing={STEADY} />);
    const replayed = island('Replayed');
    const replay = replayed.getByRole('button', { name: 'Replay demo' });
    await expect.element(replay).toBeVisible();
    const field = replayed.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Mine');
    await userEvent.keyboard('{Enter}');
    await expect.element(replayed.getByRole('heading', { name: 'Mine' })).toBeVisible();

    await userEvent.click(replay);
    await expect.element(replayed.getByRole('heading', { name: START.title })).toBeVisible();
    await expect.element(replayed.getByText(`Chart type: ${START.chartType}`)).toBeVisible();
    await expect.element(replay).toBeVisible();
    expect(seen(replayed).title).toBe(END.title);
    expect(seen(replayed).chartType).toBe(`Chart type: ${END.chartType}`);
  });

  test('on a coarse pointer the end state shows, and Play runs the beats without a cursor', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    await render(<Fixture label="Touch" timing={STEADY} />);
    const touch = island('Touch');
    const play = touch.getByRole('button', { name: 'Play demo' });
    await expect.element(play).toBeVisible();
    expect(seen(touch).title).toBe(END.title);
    expect(cursorIn(touch).query()).toBeNull();

    await userEvent.click(play);
    await expect.element(touch.getByText(`Chart type: ${START.chartType}`)).toBeVisible();
    await expect.element(touch.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(seen(touch).title).toBe(END.title);
    expect(seen(touch).chartType).toBe(`Chart type: ${END.chartType}`);
    expect(cursorIn(touch).query()).toBeNull();
  });
});
