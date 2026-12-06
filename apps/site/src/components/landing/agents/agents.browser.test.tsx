/**
 * The agents demo as a reader drives it in Chromium: the real session, core's
 * operations and OpenChart drawing the chart. Each turn's jump button shows that
 * turn's transcript, chart and Undo line; a jump back restores the earlier
 * chart; under reduced motion the finished session shows with nothing playing.
 * The player's clock is held, so playback moves only when a test advances it.
 */

import '@steamfield/ui/reveal/styles.css';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { holdClock, preferReducedMotion } from '../../../demo/test/landing-demo';
import {
  findDataTurn,
  highlightTurn,
  rangeTurn,
  suggestTurn,
  titleTurn,
} from '../../../landing/agents';
import { OPENDATA_SOURCE } from '../../../landing/opendata';
import { CHART_LABEL } from './AgentChart';
import { AgentsDemo } from './AgentsDemo';

const PLAN_TITLE = findDataTurn.proposal.title;
const SERIES = ['Coal', 'Oil', 'Gas', 'Nuclear', 'Renewables'] as const;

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

/**
 * Moves the held clock on in steps until `locator` is on the page. A step is
 * far shorter than the gap between one turn's change and the next turn's.
 */
async function playUntil(locator: Locator) {
  await expect
    .poll(() => {
      // Synchronous, so React renders once per step instead of once per held frame.
      vi.advanceTimersByTime(500);
      return locator.query() !== null;
    })
    .toBe(true);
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

describe('the agents demo', () => {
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
});
