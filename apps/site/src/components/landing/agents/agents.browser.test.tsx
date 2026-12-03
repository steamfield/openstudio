/**
 * The agents demo as a reader drives it in Chromium: the real session, core's
 * operations and OpenChart drawing the chart. Each turn's jump button shows that
 * turn's transcript, chart and Undo line; a jump back restores the earlier
 * chart; under reduced motion the finished session shows with nothing playing.
 */

import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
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

const PLAN_TITLE = findDataTurn.plan.title;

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
  return lists.map((list) =>
    [...list.element().querySelectorAll('li')].map((item) => item.textContent ?? ''),
  );
}

/** The stroke a series' line is drawn in, found by the label OpenChart gives the series. */
function seriesColor(chart: Locator, series: string): string {
  const line = chart.getByLabelText(`${series}: line with 10 data points`).element();
  const path = line.querySelector('path');
  return path ? getComputedStyle(path).stroke : '';
}

/**
 * Jumps to `turn` (1-based) and holds it there: waits for the turn's Undo line,
 * then pauses, or for the last turn waits for the session to finish.
 */
async function jumpTo(screen: Awaited<ReturnType<typeof renderDemo>>, turn: number) {
  await screen.jumps.getByRole('button', { name: String(turn), exact: true }).click();
  const expected = TURNS[turn - 1];
  await expect
    .element(screen.screen.getByText(expected?.undo ?? '', { exact: true }))
    .toBeVisible();
  if (turn === TURNS.length) {
    await expect.element(screen.screen.getByRole('button', { name: 'Replay' })).toBeVisible();
  } else {
    await screen.screen.getByRole('button', { name: 'Pause' }).click();
  }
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

// The session plays in real time (about 40 s at 1x), and a jump plays on from the turn's
// start, so reaching turn 5 and then jumping back takes most of 20 s on a fast machine.
describe('the agents demo', { timeout: 45_000 }, () => {
  // Turn 5 is checked the same way in the jump-back case below.
  it.each([
    1, 2, 3, 4,
  ])('jumping to turn %i shows its transcript, chart and Undo line', async (turn) => {
    const screen = await renderDemo();
    await jumpTo(screen, turn);
    await expectTurn(screen, turn);
    const pandemic = screen.chart.getByText(rangeTurn.range.text, { exact: true });
    if (turn >= 3) await expect.element(pandemic).toBeVisible();
    else await expect.element(pandemic).not.toBeInTheDocument();
  });

  it('jumping to turn 5 shows its result, and jumping back to turn 2 restores the plain line chart', async () => {
    const screen = await renderDemo();
    await jumpTo(screen, 2);
    const plainCoal = seriesColor(screen.chart, 'Coal');
    await jumpTo(screen, 5);
    await expectTurn(screen, 5);
    await expect
      .element(screen.chart.getByText(rangeTurn.range.text, { exact: true }))
      .toBeVisible();
    await expect.element(screen.chart.getByText(OPENDATA_SOURCE, { exact: true })).toBeVisible();
    // Highlighting Renewables draws Coal in another color.
    expect(seriesColor(screen.chart, 'Coal')).not.toBe(plainCoal);

    await jumpTo(screen, 2);
    await expectTurn(screen, 2);
    await expect
      .element(screen.chart.getByText(rangeTurn.range.text, { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(screen.chart.getByText(TITLE, { exact: true })).not.toBeInTheDocument();
    await expect.element(screen.chart.getByText(PLAN_TITLE, { exact: true })).toBeVisible();
    await expect.poll(() => seriesColor(screen.chart, 'Coal')).toBe(plainCoal);
  });

  it('waits for its frame to finish entering before it mounts the chart', async () => {
    document.documentElement.setAttribute('data-motion-ready', 'true');
    const screen = await renderDemo((demo) => (
      <div data-reveal="">
        <div data-motion="scale-in-media">{demo}</div>
      </div>
    ));
    await jumpTo(screen, 2);
    await expect.element(screen.chart.getByRole('img')).not.toBeInTheDocument();
    screen.chart.element().closest('[data-reveal]')?.setAttribute('data-revealed', 'true');
    await expect
      .element(screen.chart.getByRole('img', { name: TURNS[1].chart.name }))
      .toBeVisible();
  });

  it('shows the finished session with no clock under reduced motion', async () => {
    const original = window.matchMedia.bind(window);
    const reduced = vi
      .spyOn(window, 'matchMedia')
      .mockImplementation((query) =>
        original(query === '(prefers-reduced-motion: reduce)' ? 'all' : query),
      );
    onTestFinished(() => reduced.mockRestore());
    const screen = await renderDemo();
    await expectTurn(screen, 5);
    await expect.element(screen.jumps).not.toBeInTheDocument();
    for (const name of ['Play', 'Pause', 'Replay', 'Next']) {
      await expect.element(screen.screen.getByRole('button', { name })).not.toBeInTheDocument();
    }
  });
});
