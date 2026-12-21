/**
 * The agents demo in Chromium, part two: reduced motion, the paused request, desktop and phone heights, and thinking entries.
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
import { AgentDemo } from '@steamfield/ui/react/agent-demo';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { holdClock, preferReducedMotion } from '../../../demo/test/landing-demo';
import { titleTurn } from '../../../landing/agents';
import { chartSvg } from '../../../test/chart-svg';
import {
  expectTurn,
  jumpTo,
  literal,
  newestChange,
  playUntil,
  press,
  renderDemo,
  stepUntil,
  TURNS,
} from './agents.test-support';

/** .agents-stage's hairline, outside the figure and the Undo line. */
const CARD_BORDER = 1;

afterEach(() => {
  document.documentElement.removeAttribute('data-motion-ready');
});

/** Stops at a change before the next transcript entry can start. */
async function playToChange(locator: Locator, stepMs = 50) {
  await stepUntil(
    stepMs,
    () =>
      locator.query()?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ??
      false,
    String(locator),
  );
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

describe('the agents demo', () => {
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

  // Each turn follows the previous one: the card height and origin must stay constant
  // through the session while its newest wrapped entry remains beside the chart.
  it.each([
    { width: 375, height: 812 },
    { width: 360, height: 640 },
  ])(
    'keeps the chart and newest wrapped entry together at $width by $height',
    async ({ width, height }) => {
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
          // The waiting transcript already contains every change. Wait for the live turn
          // to replace it before looking for the first entry, without stepping past the entry.
          const last = newestChange(screen, TURNS.length);
          await stepUntil(50, () => !last.query(), 'the live transcript');
        }
        const entry = newestChange(screen, turn);
        // The last change stays through the turn's pause. Limit real frame waits across five turns.
        await playToChange(entry, 125);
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
    },
  );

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
      .toEqual({ svgHeight: 416, plotHeight: 149.9 });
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
