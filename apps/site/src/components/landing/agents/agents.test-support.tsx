/**
 * Shared fixtures for the agents demo's browser tests: the turns, the rendered demo, playback steppers and layout readers.
 */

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
import type { ReactElement } from 'react';
import { expect, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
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

export const PLAN_TITLE = findDataTurn.proposal.title;

/** `text` as a pattern that matches it literally. */
export const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const TITLE = titleTurn.title;

/**
 * What each turn leaves on screen: its request, the change list each of its tool
 * calls adds, the Undo line, and the chart.
 */
export const TURNS: readonly {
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

export async function renderDemo(wrap?: (demo: ReactElement) => ReactElement) {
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
export async function changeLists(transcript: Locator): Promise<string[][]> {
  const lists = await transcript.getByRole('list', { name: 'What changed' }).all();
  return Promise.all(
    lists.map(async (list) =>
      (await list.getByRole('listitem').all()).map((item) => item.element().textContent ?? ''),
    ),
  );
}

// The real frame clock, kept before holdClock fakes requestAnimationFrame.
export const paint = requestAnimationFrame.bind(window);

/** Held time a whole session (about 32 s) fits in with room to spare. */
export const PLAYBACK_BUDGET_MS = 60_000;

/**
 * Moves the held clock on `stepMs` at a time until `reached` is true, letting
 * React commit after each step. The budget counts held time, not wall time, so
 * a slow host takes longer but reaches the same point.
 */
export async function stepUntil(stepMs: number, reached: () => boolean, what: string) {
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
export async function playUntil(locator: Locator) {
  await stepUntil(500, () => locator.query() !== null, String(locator));
}

/**
 * Jumps to `turn` (1-based) and plays until the turn's last change has run: its
 * Undo line for turns 1 to 4, the end of the session for turn 5.
 */
export async function jumpTo(screen: Awaited<ReturnType<typeof renderDemo>>, turn: number) {
  await screen.jumps.getByRole('button', { name: String(turn), exact: true }).click();
  await playUntil(
    turn === TURNS.length
      ? screen.screen.getByRole('button', { name: 'Replay' })
      : screen.screen.getByText(TURNS[turn - 1]?.undo ?? '', { exact: true }),
  );
}

/** Asserts the whole transcript, chart and Undo line `turn` (1-based) leaves. */
export async function expectTurn(screen: Awaited<ReturnType<typeof renderDemo>>, turn: number) {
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

/** Presses a control without letting Vitest advance the held clock to find it. */
export async function press(control: Locator) {
  const element = control.element();
  if (!(element instanceof HTMLElement)) throw new Error('The control cannot take focus.');
  element.focus();
  await userEvent.keyboard('{Enter}');
}

/** The last change is the newest entry when the chart reaches this turn. */
export function newestChange(screen: Awaited<ReturnType<typeof renderDemo>>, turn: number) {
  const text = TURNS[turn - 1]?.changes.at(-1)?.at(-1) ?? '';
  return screen.transcript.getByText(text, { exact: true });
}
