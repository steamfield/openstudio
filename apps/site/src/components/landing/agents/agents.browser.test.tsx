/**
 * The agents demo as a reader drives it in Chromium: the real session, core's
 * operations and OpenChart drawing the chart. Each turn's jump button shows that
 * turn's transcript, chart and Undo line; a jump back restores the earlier
 * chart; under reduced motion the finished session shows with nothing playing.
 * The player's clock is held, so playback moves only when a test advances it.
 */
import '@steamfield/ui/reveal/styles.css';
import '../../../styles/global.css';
import '../../../styles/landing.css';
import '../../../demo/styles/demo-still.css';
import '../../shared/chart-fonts';
import '../../../lib/fonts';
import { AgentDemo } from '@steamfield/ui/react/agent-demo';
import { within } from '@testing-library/dom';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { holdClock, preferReducedMotion } from '../../../demo/test/landing-demo';
import {
  findDataTurn,
  highlightTurn,
  rangeTurn,
  suggestTurn,
  titleTurn,
} from '../../../landing/agents';
import { OPENDATA_SOURCE } from '../../../landing/opendata';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { chartSvg } from '../../../test/chart-svg';
import { CHART_LABEL } from './AgentChart';
import { AgentsDemo } from './AgentsDemo';

const DEMO_ID = demoEntry('landing/agents').id;
const PLAN_TITLE = findDataTurn.proposal.title;
const SERIES = ['Coal', 'Oil', 'Gas', 'Nuclear', 'Renewables'] as const;
/** .agents-stage's hairline, outside the figure and the Undo line. */
const CARD_BORDER = 1;

/** `text` as a pattern that matches it literally. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TITLE = titleTurn.title;

/**
 * What each turn leaves on screen: its request, the change list each of its tool
 * calls adds, the Undo line, and the chart.
 */
const TURNS: readonly {
  request: string;
  changes: string[][];
  undo: string;
  chart: { role: 'grid' | 'img'; name: string | RegExp };
}[] = [
  {
    request: findDataTurn.question,
    changes: [['Use OpenData data']],
    undo: 'Undo: Use OpenData data',
    chart: { role: 'grid', name: `Table: ${PLAN_TITLE}` },
  },
  {
    request: suggestTurn.request,
    changes: [['Change chart type to Line']],
    undo: 'Undo: Assistant: Each source as a line',
    chart: { role: 'img', name: new RegExp(`^Line chart showing ${literal(PLAN_TITLE)} `) },
  },
  {
    request: rangeTurn.request,
    changes: [['Add the range “Pandemic”']],
    undo: 'Undo: Assistant: Add the range “Pandemic”',
    chart: { role: 'img', name: new RegExp(`^Line chart showing ${literal(PLAN_TITLE)} `) },
  },
  {
    request: highlightTurn.request,
    changes: [['Highlight Renewables']],
    undo: 'Undo: Assistant: Highlight Renewables',
    chart: { role: 'img', name: new RegExp(`^Line chart showing ${literal(PLAN_TITLE)} `) },
  },
  {
    request: titleTurn.request,
    changes: [[`Set the title to “${TITLE}”`], [`Set the source to “${OPENDATA_SOURCE}”`]],
    undo: `Undo: Assistant: Set the title to “${TITLE}”`,
    chart: { role: 'img', name: new RegExp(`^Line chart showing ${literal(TITLE)} `) },
  },
];

afterEach(() => {
  document.documentElement.removeAttribute('data-motion-ready');
});

async function renderDemo(wrap?: (demo: ReactElement) => ReactElement) {
  await page.viewport(1280, 900);
  const demo = <AgentsDemo />;
  const screen = await render(wrap ? wrap(demo) : demo);
  return {
    screen,
    transcript: screen.getByRole('group', { name: 'Assistant session' }),
    chart: screen.getByRole('figure', { name: CHART_LABEL }),
    jumps: screen.getByRole('group', { name: 'Jump to turn' }),
  };
}

/** The text of every "What changed" list in the transcript, in order. */
async function changeLists(transcript: Locator): Promise<string[][]> {
  const lists = await transcript.getByRole('list', { name: 'What changed' }).all();
  return Promise.all(
    lists.map(async (list) =>
      (await list.getByRole('listitem').all()).map((item) => item.element().textContent ?? ''),
    ),
  );
}

/** The stroke each series' line is drawn in, found by the label OpenChart gives the series. */
function seriesColors(chart: Locator): Record<(typeof SERIES)[number], string> {
  const stroke = (series: string) => {
    const line = chart.getByLabelText(`${series}: line with 10 data points`).query();
    const path = line?.querySelector('path');
    return path ? getComputedStyle(path).stroke : '';
  };
  return {
    Coal: stroke('Coal'),
    Oil: stroke('Oil'),
    Gas: stroke('Gas'),
    Nuclear: stroke('Nuclear'),
    Renewables: stroke('Renewables'),
  };
}

// The real frame clock, kept before holdClock fakes requestAnimationFrame.
const paint = requestAnimationFrame.bind(window);
/** Held time a whole session (about 32 s) fits in with room to spare. */
const PLAYBACK_BUDGET_MS = 60_000;

/**
 * Moves the held clock on `stepMs` at a time until `reached` is true, letting
 * React commit after each step. The budget counts held time, not wall time, so
 * a slow host takes longer but reaches the same point.
 */
async function stepUntil(stepMs: number, reached: () => boolean, what: string) {
  for (let held = 0; held < PLAYBACK_BUDGET_MS; held += stepMs) {
    // Synchronous, so React renders once per step instead of once per held frame.
    vi.advanceTimersByTime(stepMs);
    await new Promise(paint);
    if (reached()) return;
  }
  throw new Error(`Playback did not reach ${what} within ${PLAYBACK_BUDGET_MS} ms of held time.`);
}

/**
 * Moves the held clock on in steps until `locator` is on the page. A step is
 * far shorter than the gap between one turn's change and the next turn's.
 */
async function playUntil(locator: Locator) {
  await stepUntil(500, () => locator.query() !== null, String(locator));
}

/** Stops at a change before the next transcript entry can start. */
async function playToChange(locator: Locator) {
  await stepUntil(
    50,
    () =>
      locator.query()?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ??
      false,
    String(locator),
  );
}

/**
 * Jumps to `turn` (1-based) and plays until the turn's last change has run: its
 * Undo line for turns 1 to 4, the end of the session for turn 5.
 */
async function jumpTo(screen: Awaited<ReturnType<typeof renderDemo>>, turn: number) {
  await screen.jumps.getByRole('button', { name: String(turn), exact: true }).click();
  await playUntil(
    turn === TURNS.length
      ? screen.screen.getByRole('button', { name: 'Replay' })
      : screen.screen.getByText(TURNS[turn - 1]?.undo ?? '', { exact: true }),
  );
}

/** Asserts the whole transcript, chart and Undo line `turn` (1-based) leaves. */
async function expectTurn(screen: Awaited<ReturnType<typeof renderDemo>>, turn: number) {
  const { transcript, chart } = screen;
  for (const [index, { request }] of TURNS.entries()) {
    // A message reads "You: <request>"; the prefix is for screen readers.
    const message = transcript.getByText(new RegExp(`${literal(request)}$`));
    if (index < turn) await expect.element(message).toBeVisible();
    else await expect.element(message).not.toBeInTheDocument();
  }
  expect(await changeLists(transcript)).toEqual(
    TURNS.slice(0, turn).flatMap(({ changes }) => changes),
  );
  const { role, name } = TURNS[turn - 1]?.chart ?? TURNS[0].chart;
  await expect.element(chart.getByRole(role, { name })).toBeVisible();
  await expect
    .element(screen.screen.getByText(TURNS[turn - 1]?.undo ?? '', { exact: true }))
    .toBeVisible();
}

/** Measures the whole chart card, including its Undo line. */
function chartCard(screen: Awaited<ReturnType<typeof renderDemo>>) {
  const figure = screen.chart.element().getBoundingClientRect();
  const undo = screen.screen
    .getByText(/^(Undo: |Nothing to undo yet$)/)
    .element()
    .getBoundingClientRect();
  return new DOMRect(
    figure.left,
    figure.top - CARD_BORDER,
    figure.width,
    undo.bottom - figure.top + 2 * CARD_BORDER,
  );
}

/** A box fits without clipping any wrapped line or either horizontal edge. */
function fitsViewport(box: DOMRect) {
  return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
}

/** Presses a control without letting Vitest advance the held clock to find it. */
async function press(control: Locator) {
  const element = control.element();
  if (!(element instanceof HTMLElement)) throw new Error('The control cannot take focus.');
  element.focus();
  await userEvent.keyboard('{Enter}');
}

/** The last change is the newest entry when the chart reaches this turn. */
function newestChange(screen: Awaited<ReturnType<typeof renderDemo>>, turn: number) {
  const text = TURNS[turn - 1]?.changes.at(-1)?.at(-1) ?? '';
  return screen.transcript.getByText(text, { exact: true });
}

describe('the agents demo', () => {
  it.each([
    'server',
    'waiting',
  ])('keeps the %s static transcript box at its phone height', async (mode) => {
    holdClock({ frames: true });
    const screen =
      mode === 'server'
        ? await render(
            <section
              aria-label="Server agents"
              dangerouslySetInnerHTML={{ __html: renderToString(<AgentsDemo />) }}
            />,
          )
        : (
            await renderDemo((demo) => (
              <section aria-label="Waiting agents" style={{ paddingBlock: 1000 }}>
                {demo}
              </section>
            ))
          ).screen;
    await page.viewport(375, 812);
    const transcript = screen.getByRole('group', { name: 'Assistant session' });
    await expect.element(transcript).toBeVisible();
    const box = transcript.element().closest('[data-static]');
    if (!box) throw new Error('The waiting transcript must be static.');
    const height = getComputedStyle(box).getPropertyValue('--sf-demo-height');
    const expected =
      Number.parseFloat(height) *
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(height).toBe('8rem');
    expect(box.getBoundingClientRect().height).toBe(expected);
  });

  it('keeps the server chart drawing filling its frame beside the transcript still', async () => {
    await page.viewport(1280, 900);
    const html = renderToString(
      <AgentsDemo>
        <svg
          role="img"
          aria-label="Finished chart"
          viewBox="0 0 640 420"
          width="640"
          height="420"
        />
      </AgentsDemo>,
    );
    const screen = await render(<div dangerouslySetInnerHTML={{ __html: html }} />);
    const chart = screen.getByRole('figure', { name: CHART_LABEL });
    const box = (element: Element) => {
      const bounds = element.getBoundingClientRect();
      return { width: Math.round(bounds.width), height: Math.round(bounds.height) };
    };
    expect(box(chart.getByRole('img', { name: 'Finished chart' }).element())).toEqual(
      box(chart.element()),
    );
  });

  it('full playback and Replay match the server transcript and Undo without moving the reader', async () => {
    const sdk = fakeSdk();
    await initAnalytics({ key: 'test-key', site: 'openstudio' }, sdk.load);
    sdk.fireLoaded();
    const server = document.createElement('div');
    server.innerHTML = renderToString(<AgentsDemo />);
    const serverTranscript = within(server).getByRole('group', { name: 'Assistant session' });
    const expected = {
      transcript: serverTranscript.textContent,
      undo: within(server).getByText(/^Undo: /).textContent,
    };
    holdClock({ frames: true });
    const screen = await renderDemo();
    const read = () => ({
      transcript: screen.transcript.element().textContent,
      undo: screen.screen.getByText(/^Undo: /).element().textContent,
    });
    await playUntil(screen.screen.getByRole('button', { name: 'Replay', exact: true }));
    await expectTurn(screen, 5);
    expect(read()).toEqual(expected);
    const replay = screen.screen.getByRole('button', { name: 'Replay', exact: true });
    const element = replay.element();
    if (!(element instanceof HTMLElement)) throw new Error('Replay must be focusable.');
    element.focus();
    const before = { x: scrollX, y: scrollY, href: location.href };
    const downloads = vi.spyOn(URL, 'createObjectURL');
    onTestFinished(() => downloads.mockRestore());
    await userEvent.keyboard('{Enter}');
    await expect
      .element(screen.screen.getByRole('button', { name: 'Pause', exact: true }))
      .toBeVisible();
    // Replay starts over: the last request, on screen before, waits for playback to reach it.
    expect(
      screen.transcript.getByText(new RegExp(`${literal(TURNS[4].request)}$`)).query(),
    ).toBeNull();
    await playUntil(replay);
    await expectTurn(screen, 5);
    expect(read()).toEqual(expected);
    expect({
      x: scrollX,
      y: scrollY,
      href: location.href,
      focused: document.activeElement === element,
      downloads: downloads.mock.calls,
    }).toEqual({ ...before, focused: true, downloads: [] });
    expect(sdk.calls.filter((call) => call[1] === 'demo_interacted')).toEqual([
      ['capture', 'demo_interacted', { demo: DEMO_ID, page: location.pathname, action: 'done' }],
      ['capture', 'demo_interacted', { demo: DEMO_ID, page: location.pathname, action: 'done' }],
    ]);
  });

  it('fills the waiting phone transcript with the finished session until the first live request', async () => {
    holdClock({ frames: true });
    const screen = await renderDemo((demo) => (
      <section aria-label="Waiting agents" style={{ paddingBlock: 1000 }}>
        <div className="landing-container">{demo}</div>
      </section>
    ));
    await page.viewport(375, 812);
    await expect
      .poll(() => changeLists(screen.transcript))
      .toEqual(TURNS.flatMap(({ changes }) => changes));
    const last = newestChange(screen, 5);
    await expect.element(last).toBeVisible();
    await expect
      .poll(() => {
        const pane = screen.transcript.element().getBoundingClientRect();
        const entry = last.element().getBoundingClientRect();
        return entry.top >= pane.top && entry.bottom <= pane.bottom;
      })
      .toBe(true);
    const first = screen.jumps.getByRole('button', { name: '1', exact: true });
    first.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    await press(first);
    // The same wait the jump cases use: a slow host steps too little held time for a 5 s poll.
    await playUntil(screen.screen.getByText(TURNS[0]?.undo ?? '', { exact: true }));
    expect(await changeLists(screen.transcript)).toEqual(TURNS[0]?.changes);
  });

  // Turn 5 is checked the same way in the jump-back case below.
  it.each([
    1, 2, 3, 4,
  ])('jumping to turn %i shows its transcript, chart and Undo line', async (turn) => {
    holdClock({ frames: true });
    const screen = await renderDemo();
    await jumpTo(screen, turn);
    await expectTurn(screen, turn);
    const pandemic = screen.chart.getByText(rangeTurn.range.text, { exact: true });
    if (turn >= 3) await expect.element(pandemic).toBeVisible();
    else await expect.element(pandemic).not.toBeInTheDocument();
  });

  it("turn 1's table, taller than the chart, stays above the Undo line", async () => {
    holdClock({ frames: true });
    const screen = await renderDemo();
    await jumpTo(screen, 1);
    const table = screen.chart.getByRole('grid', { name: `Table: ${PLAN_TITLE}` });
    await expect.element(table).toBeVisible();
    const undoTop = screen.screen
      .getByText(TURNS[0].undo, { exact: true })
      .element()
      .getBoundingClientRect().top;
    const grid = table.element();
    // Where the reader can see or press a part of the table: every cell's center that hit-tests to it.
    const reachable = (cells: Element[]) =>
      cells
        .map((cell) => cell.getBoundingClientRect())
        .filter((box) => {
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return hit !== null && grid.contains(hit);
        })
        .map((box) => Math.round(box.top + box.height / 2));
    const cells = table.getByRole('gridcell').elements();
    expect(cells.length).toBeGreaterThan(0);
    const shown = reachable(cells);
    // Some cells are in reach, and none at or below the Undo line, where the rows used to spill.
    expect({
      some: shown.length > 0,
      belowUndo: shown.filter((center) => center >= undoTop),
    }).toEqual({
      some: true,
      belowUndo: [],
    });
  });

  it('jumping to turn 5 shows its result, and jumping back to turn 2 restores the plain line chart', async () => {
    holdClock({ frames: true });
    const screen = await renderDemo();
    await jumpTo(screen, 2);
    const plain = seriesColors(screen.chart);
    expect(new Set(Object.values(plain)).size).toBe(SERIES.length);
    expect(Object.values(plain)).not.toContain('');

    await jumpTo(screen, 5);
    await expectTurn(screen, 5);
    await expect
      .element(screen.chart.getByText(rangeTurn.range.text, { exact: true }))
      .toBeVisible();
    await expect.element(screen.chart.getByText(OPENDATA_SOURCE, { exact: true })).toBeVisible();
    // OpenChart's highlight transition has finished once the other four share one color.
    await expect
      .poll(() => new Set(SERIES.slice(0, 4).map((name) => seriesColors(screen.chart)[name])).size)
      .toBe(1);
    const highlighted = seriesColors(screen.chart);
    const gray = highlighted.Coal;
    expect(highlighted).toEqual({
      Coal: gray,
      Oil: gray,
      Gas: gray,
      Nuclear: gray,
      Renewables: plain.Renewables,
    });
    expect(gray).not.toBe('');
    expect(gray).not.toBe(plain.Renewables);

    // Right after the jump the view is at turn 2's start, before its change has run.
    await screen.jumps.getByRole('button', { name: '2', exact: true }).click();
    await expect
      .element(screen.chart.getByRole('grid', { name: `Table: ${PLAN_TITLE}` }))
      .toBeVisible();
    await expect.element(screen.screen.getByText(TURNS[0].undo, { exact: true })).toBeVisible();

    await playUntil(screen.screen.getByText(TURNS[1].undo, { exact: true }));
    await expectTurn(screen, 2);
    await expect
      .element(screen.chart.getByText(rangeTurn.range.text, { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(screen.chart.getByText(TITLE, { exact: true })).not.toBeInTheDocument();
    await expect.element(screen.chart.getByText(PLAN_TITLE, { exact: true })).toBeVisible();
    await expect.poll(() => seriesColors(screen.chart)).toEqual(plain);
  });

  it('waits for its frame to finish entering before it mounts the chart', async () => {
    holdClock({ frames: true });
    document.documentElement.setAttribute('data-motion-ready', 'true');
    const screen = await renderDemo((demo) => (
      <div data-reveal="">
        <div data-motion="scale-in-media">{demo}</div>
      </div>
    ));
    await jumpTo(screen, 2);
    await expect.element(screen.chart.getByRole('img')).not.toBeInTheDocument();

    const frame = screen.chart.element().closest('[data-motion]');
    frame?.closest('[data-reveal]')?.setAttribute('data-revealed', 'true');
    // The reveal stylesheet's transition is running on the frame, and the chart waits for it.
    const entrance = frame?.getAnimations() ?? [];
    expect(entrance.length).toBeGreaterThan(0);
    // Halfway through the 480 ms entrance, React has long since rendered whatever it would.
    await expect.poll(() => Number(entrance[0]?.currentTime ?? 0)).toBeGreaterThan(240);
    expect(entrance.map(({ playState }) => playState)).toContain('running');
    expect(screen.chart.getByRole('img').query()).toBeNull();
    await Promise.all(entrance.map((animation) => animation.finished));

    await expect
      .element(screen.chart.getByRole('img', { name: TURNS[1].chart.name }))
      .toBeVisible();
  });

  it('shows the finished session with no clock under reduced motion', async () => {
    preferReducedMotion();
    const screen = await renderDemo();
    await expectTurn(screen, 5);
    await expect.element(screen.jumps).not.toBeInTheDocument();
    for (const name of ['Play', 'Pause', 'Replay', 'Next']) {
      await expect.element(screen.screen.getByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it.each([
    { width: 375, height: 812 },
    { width: 360, height: 640 },
  ])('keeps the chart and newest wrapped entry together at $width by $height', async ({
    width,
    height,
  }) => {
    holdClock({ frames: true });
    const screen = await renderDemo((demo) => (
      <section aria-label="Agents" style={{ paddingBlock: 1000 }}>
        <div className="landing-container">{demo}</div>
      </section>
    ));
    await page.viewport(width, height);
    const first = screen.jumps.getByRole('button', { name: '1', exact: true });
    first.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    await expect
      .element(screen.chart.getByRole('img', { name: /^Line chart showing/ }))
      .toBeVisible();
    const sizes = [chartCard(screen).height];
    const offsets = [];
    const island = screen.screen.getByRole('region', { name: 'Agents', exact: true });
    for (let turn = 1; turn <= 5; turn += 1) {
      await press(screen.jumps.getByRole('button', { name: String(turn), exact: true }));
      if (turn === 1) {
        await expect
          .poll(
            async () => {
              vi.advanceTimersByTime(500);
              return changeLists(screen.transcript);
            },
            { interval: 0 },
          )
          .toEqual(TURNS[0]?.changes);
      }
      const entry = newestChange(screen, turn);
      await playToChange(entry);
      await press(screen.screen.getByRole('button', { name: 'Pause', exact: true }));
      await expect.element(entry).toBeVisible();
      await expectTurn(screen, turn);
      // On the shorter phone the controls can leave the screen, but the cause stays above the plot.
      first.element().scrollIntoView({ block: 'start', behavior: 'instant' });
      if (height === 640) window.scrollBy({ top: 100, behavior: 'instant' });
      await expect
        .poll(() => ({
          chart: fitsViewport(
            height === 640 ? screen.chart.element().getBoundingClientRect() : chartCard(screen),
          ),
          newest: fitsViewport(entry.element().getBoundingClientRect()),
          uncut:
            entry.element().getBoundingClientRect().top >=
              screen.transcript.element().getBoundingClientRect().top &&
            entry.element().getBoundingClientRect().bottom <=
              screen.transcript.element().getBoundingClientRect().bottom,
        }))
        .toEqual({ chart: true, newest: true, uncut: true });
      sizes.push(chartCard(screen).height);
      offsets.push(chartCard(screen).top - island.element().getBoundingClientRect().top);
    }
    expect(sizes).toEqual(Array(6).fill(sizes[0]));
    expect(offsets).toEqual(Array(5).fill(offsets[0]));
  });

  it('keeps the full highlighted plot height while the title request is paused', async () => {
    holdClock({ frames: true });
    const screen = await renderDemo((demo) => (
      <section aria-label="Agents" style={{ paddingBlock: 1000 }}>
        <div className="landing-container">{demo}</div>
      </section>
    ));
    await page.viewport(360, 640);
    await press(screen.jumps.getByRole('button', { name: '5', exact: true }));
    const request = screen.transcript.getByText(new RegExp(`${literal(titleTurn.request)}$`));
    await playToChange(request);
    await press(screen.screen.getByRole('button', { name: 'Pause', exact: true }));
    await expect
      .element(screen.screen.getByText(TURNS[3]?.undo ?? '', { exact: true }))
      .toBeVisible();
    await expect
      .poll(() => {
        const svg = chartSvg(screen.chart.getByRole('img').element());
        return {
          svgHeight: svg.getBoundingClientRect().height,
          plotHeight: Number(svg.querySelector('clipPath rect')?.getAttribute('height')),
        };
      })
      .toEqual({ svgHeight: 416, plotHeight: 183.5 });
  });

  it('keeps the longest request fully wrapped above the chart while paused and crossing 1024px', async () => {
    holdClock({ frames: true });
    const screen = await renderDemo((demo) => (
      <section aria-label="Agents" style={{ paddingBlock: 1000 }}>
        <div className="landing-container">{demo}</div>
      </section>
    ));
    await page.viewport(360, 640);
    await press(screen.jumps.getByRole('button', { name: '5', exact: true }));
    const request = screen.transcript.getByText(new RegExp(`${literal(titleTurn.request)}$`));
    await playToChange(request);
    await press(screen.screen.getByRole('button', { name: 'Pause', exact: true }));
    const paused = screen.transcript.element().textContent;
    const first = screen.jumps.getByRole('button', { name: '1', exact: true });
    first.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    window.scrollBy({ top: 100, behavior: 'instant' });
    expect({
      request: fitsViewport(request.element().getBoundingClientRect()),
      uncut:
        request.element().getBoundingClientRect().top >=
        screen.transcript.element().getBoundingClientRect().top,
      chart: fitsViewport(screen.chart.element().getBoundingClientRect()),
      wraps: request.element().getBoundingClientRect().height > 40,
    }).toEqual({ request: true, uncut: true, chart: true, wraps: true });
    await page.viewport(1024, 900);
    await vi.advanceTimersByTimeAsync(1000);
    expect(screen.transcript.element().textContent).toBe(paused);
    expect(screen.transcript.element().getBoundingClientRect().height).toBe(480);
    await page.viewport(1023, 812);
    expect(screen.transcript.element().getBoundingClientRect().height).toBe(128);
    await press(screen.screen.getByRole('button', { name: 'Play', exact: true }));
    await playUntil(screen.screen.getByRole('button', { name: 'Replay', exact: true }));
    await expectTurn(screen, 5);
  });

  it('keeps the paused request and thinking dots readable after their entrances finish', async () => {
    holdClock({ frames: true });
    const screen = await renderDemo((demo) => (
      <section aria-label="Agents" style={{ paddingBlock: 1000 }}>
        <div className="landing-container">{demo}</div>
      </section>
    ));
    await page.viewport(360, 640);
    await press(screen.jumps.getByRole('button', { name: '5', exact: true }));
    const request = screen.transcript.getByText(new RegExp(`${literal(titleTurn.request)}$`));
    await playToChange(request);
    const thinking = screen.transcript.getByRole('img', { name: 'Agent thinking' });
    await playToChange(thinking);
    await Promise.all(
      [request, thinking]
        .flatMap((entry) => entry.element().getAnimations())
        .map((animation) => animation.finished),
    );
    await press(screen.screen.getByRole('button', { name: 'Pause', exact: true }));
    screen.jumps
      .getByRole('button', { name: '1', exact: true })
      .element()
      .scrollIntoView({ block: 'start', behavior: 'instant' });
    window.scrollBy({ top: 100, behavior: 'instant' });
    const message = request.element().getBoundingClientRect();
    const pane = screen.transcript.element().getBoundingClientRect();
    const dots = thinking.element().getBoundingClientRect();
    expect({
      beside: dots.right <= message.left,
      withinRow: dots.top >= message.top && dots.bottom <= message.bottom,
      request: fitsViewport(message),
      uncut: message.top >= pane.top && message.bottom <= pane.bottom,
      thinking: fitsViewport(thinking.element().getBoundingClientRect()),
      chart: fitsViewport(screen.chart.element().getBoundingClientRect()),
    }).toEqual({
      beside: true,
      withinRow: true,
      request: true,
      uncut: true,
      thinking: true,
      chart: true,
    });
  });

  it('keeps the desktop transcript and chart at their existing heights through Next', async () => {
    holdClock({ frames: true });
    const screen = await renderDemo();
    await jumpTo(screen, 2);
    await press(screen.screen.getByRole('button', { name: 'Pause', exact: true }));
    const before = {
      transcript: screen.transcript.element().getBoundingClientRect().height,
      chart: chartCard(screen).height,
      figure: Math.round(screen.chart.element().getBoundingClientRect().height),
    };
    expect(before.transcript).toBe(480);
    // The page renders this card height with its bordered header and composer.
    expect(before.chart).toBe(576);
    // The page's bordered card leaves this figure height above the Undo line.
    expect(before.figure).toBe(527);
    await press(screen.screen.getByRole('button', { name: 'Next', exact: true }));
    await playUntil(screen.screen.getByText(TURNS[2]?.undo ?? '', { exact: true }));
    expect({
      transcript: screen.transcript.element().getBoundingClientRect().height,
      chart: chartCard(screen).height,
      figure: Math.round(screen.chart.element().getBoundingClientRect().height),
    }).toEqual(before);
  });

  it('keeps the finished phone transcript and chart together under reduced motion', async () => {
    onTestFinished(async () => {
      await cdp().send('Emulation.setEmulatedMedia', { features: [] });
    });
    await cdp().send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    const screen = await renderDemo((demo) => (
      <section aria-label="Agents" style={{ paddingBlock: 1000 }}>
        <div className="landing-container">{demo}</div>
      </section>
    ));
    await page.viewport(375, 812);
    await expectTurn(screen, 5);
    screen.transcript.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    const reply = screen.transcript.getByText(new RegExp(`${literal(titleTurn.reply)}$`));
    expect({
      chart: fitsViewport(chartCard(screen)),
      newest: fitsViewport(reply.element().getBoundingClientRect()),
      transcript: screen.transcript.element().getBoundingClientRect().height,
    }).toEqual({ chart: true, newest: true, transcript: 128 });
    await expect.element(screen.jumps).not.toBeInTheDocument();
  });
});

it('keeps standalone thinking entries in the transcript flow on phones', async () => {
  await page.viewport(360, 640);
  await render(
    <div className="agents-demo">
      <AgentDemo
        script={{
          steps: [
            { kind: 'thinking', ms: 10000 },
            { kind: 'agent-text', text: 'Ready' },
          ],
        }}
        position={{ ms: 1 }}
        timing={{ startDelay: 0 }}
      />
    </div>,
  );
  const dots = page.getByRole('img', { name: 'Agent thinking' });
  await expect.element(dots).toBeVisible();
  expect(getComputedStyle(dots.element()).position).toBe('static');
});
