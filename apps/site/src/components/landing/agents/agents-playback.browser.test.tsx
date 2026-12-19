/**
 * The agents demo in Chromium, part one: the server chart, full playback and Replay, jumping between turns and the entrance.
 * Real session, operations and OpenChart drawing; the player's clock is held. Shared fixtures are in agents.test-support.tsx.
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
import { within } from '@testing-library/dom';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { holdClock } from '../../../demo/test/landing-demo';
import { rangeTurn } from '../../../landing/agents';
import { OPENDATA_SOURCE } from '../../../landing/opendata';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { CHART_LABEL } from './AgentChart';
import { AgentsDemo } from './AgentsDemo';
import {
  changeLists,
  expectTurn,
  jumpTo,
  literal,
  newestChange,
  PLAN_TITLE,
  playUntil,
  press,
  renderDemo,
  TITLE,
  TURNS,
} from './agents.test-support';

const DEMO_ID = demoEntry('landing/agents').id;

const SERIES = ['Coal', 'Oil', 'Gas', 'Nuclear', 'Renewables'] as const;

afterEach(() => {
  document.documentElement.removeAttribute('data-motion-ready');
});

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

describe('the agents demo', () => {
  it.each(['server', 'waiting'])(
    'keeps the %s static transcript box at its phone height',
    async (mode) => {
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
    },
  );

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
  it.each([1, 2, 3, 4])(
    'jumping to turn %i shows its transcript, chart and Undo line',
    async (turn) => {
      holdClock({ frames: true });
      const screen = await renderDemo();
      await jumpTo(screen, turn);
      await expectTurn(screen, turn);
      const pandemic = screen.chart.getByText(rangeTurn.range.text, { exact: true });
      if (turn >= 3) await expect.element(pandemic).toBeVisible();
      else await expect.element(pandemic).not.toBeInTheDocument();
    },
  );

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
});
