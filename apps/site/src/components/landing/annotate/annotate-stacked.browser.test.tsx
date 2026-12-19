/**
 * The stacked annotate desk in Chromium: docking, caption order, the phone box and the failed chart.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in annotate.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, LIVE_UNAVAILABLE_TEXT } from '../../../demo';
import {
  advanceDemoClock,
  browserMatches,
  currentCaption,
  drawingBox,
  expectPhoneBoxAcross40rem,
  finishDockedRun,
  holdClock,
  pinnedChart,
  playUntil,
  preferReducedMotion,
  recordDockedRun,
  region,
  stageOffset,
  typedCaptions,
} from '../../../demo/test/landing-demo';
import {
  ANNOTATE_CHART_SIZES,
  ANNOTATE_PHONE_HEIGHT,
  annotateTargetName,
  NOTE_TEXT,
} from '../../../landing/annotate';
import { pointAlongLine } from '../../../test/chart-points';
import { chartSvg } from '../../../test/chart-svg';
import { Island, liveChart, MOVE_LABEL, panelOf, scrollPanel } from './annotate.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the stacked annotate desk', () => {
  it('keeps the phone still and live drawing in the same box across 40rem', async () => {
    await page.viewport(375, 667);
    preferReducedMotion();
    const server = document.createElement('div');
    server.innerHTML = renderToString(<Island label="Server box" />);
    server.style.paddingInline = '20px';
    document.body.append(server);
    onTestFinished(() => server.remove());
    const still = region('Server box')
      .getByRole('img', { includeHidden: true })
      .elements()
      .find((image) => chartSvg(image).getBoundingClientRect().width > 0);
    if (!still) throw new Error('The server has no visible phone drawing.');
    const phone = drawingBox(chartSvg(still));
    expect(phone.intrinsicHeight).toBe(ANNOTATE_PHONE_HEIGHT);
    server.remove();
    await render(
      <div style={{ paddingInline: 20 }}>
        <Island label="Live box" />
      </div>,
    );
    const island = region('Live box');
    const chart = liveChart(island);
    await expect.element(island.getByRole('table')).toBeInTheDocument();
    await expect.element(chart).toBeVisible();
    await expectPhoneBoxAcross40rem(phone, () => chartSvg(chart.element()), drawingBox);
  });

  it.each([375, 1280])(
    'moves its one control across 1024px mid-run from %ipx and finishes with Replay',
    async (width) => {
      await page.viewport(width, 812);
      browserMatches(COARSE_POINTER_QUERY, true);
      holdClock();
      await render(<Island label="Resize" />);
      const island = region('Resize');
      const bar = island.getByRole('group', { name: 'Demo controls' });
      const panel = island.getByRole('region', { name: 'Annotate' });
      await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
      await expect
        .poll(async () => {
          await advanceDemoClock(55);
          // The empty disabled field is also in the waiting still; wait for the script's note.
          const field = island.getByRole('textbox', { name: 'Text' }).query();
          return field !== null && !field.hasAttribute('disabled');
        })
        .toBe(true);
      expect(
        island
          .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
          .elements()
          .map((button) => button.getAttribute('aria-label')),
      ).toEqual(['Pause demo']);
      if (width === 375) {
        await expect.element(bar.getByRole('button', { name: 'Pause demo' })).toBeVisible();
        await expect
          .element(panel.getByRole('group', { name: 'Demo controls' }))
          .not.toBeInTheDocument();
        await expect
          .poll(
            () =>
              Math.round(bar.element().getBoundingClientRect().top) -
              Math.round(
                chartSvg(
                  island.getByRole('img', { name: /^Line chart showing/ }).element(),
                ).getBoundingClientRect().bottom,
              ),
          )
          .toBe(0);
        await expect
          .element(panel.getByRole('button', { name: 'Pause demo' }))
          .not.toBeInTheDocument();
      } else {
        await expect.element(bar).not.toBeInTheDocument();
        await expect.element(panel.getByRole('button', { name: 'Pause demo' })).toBeVisible();
      }
      await page.viewport(width === 375 ? 1280 : 375, 812);
      await expect.element(island.getByRole('button', { name: 'Replay demo' })).toBeVisible();
      expect(
        island
          .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
          .elements()
          .map((button) => button.getAttribute('aria-label')),
      ).toEqual(['Replay demo']);
      expect(panelOf(island)).toEqual({
        pressed: ['Amazon'],
        fields: [`Text: ${NOTE_TEXT}`],
        undo: MOVE_LABEL,
      });
      if (width === 375) {
        await expect.element(bar).not.toBeInTheDocument();
        await expect.element(panel.getByRole('button', { name: 'Replay demo' })).toBeVisible();
      } else {
        await expect.element(bar.getByRole('button', { name: 'Replay demo' })).toBeVisible();
        await expect
          .element(panel.getByRole('group', { name: 'Demo controls' }))
          .not.toBeInTheDocument();
        await expect
          .poll(
            () =>
              Math.round(bar.element().getBoundingClientRect().top) -
              Math.round(
                chartSvg(
                  island.getByRole('img', { name: /^Line chart showing/ }).element(),
                ).getBoundingClientRect().bottom,
              ),
          )
          .toBe(0);
      }
    },
  );

  it('joins the bar to the wide chart at 768px while docked', async () => {
    await page.viewport(768, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Wide dock" />);
    const island = region('Wide dock');
    await finishDockedRun(island);
    const chart = island.getByRole('img', { name: /^Line chart showing/ });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    expect({
      height: Math.round(chartSvg(chart.element()).getBoundingClientRect().height),
      gap:
        Math.round(bar.element().getBoundingClientRect().top) -
        Math.round(chartSvg(chart.element()).getBoundingClientRect().bottom),
    }).toEqual({
      height: Math.round(
        (chartSvg(chart.element()).getBoundingClientRect().width *
          ANNOTATE_CHART_SIZES.drawn.wide) /
          880,
      ),
      gap: 0,
    });
  });

  it('shows every caption in order with one stage origin through the full run, then clears the caption', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Captions" />);
    const island = region('Captions');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeVisible();
    await expect.element(island.getByRole('img', { name: /^Line chart showing/ })).toBeVisible();
    const run = recordDockedRun(bar, () => stageOffset(island));
    const origin = run.offsets();
    await finishDockedRun(island);
    expect(run.captions()).toEqual([
      '',
      'Highlight Amazon',
      'Add a note at Amazon’s 2024 value',
      ...typedCaptions('Text', NOTE_TEXT),
      'Drag the note to open space',
      '',
    ]);
    expect(run.offsets()).toEqual(origin);
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
    expect(currentCaption(bar)).toBe('');
  });

  it('waits while only the chart is on screen and starts with the controls visible', async () => {
    await page.viewport(375, 667);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <Island label="Visibility" />
      </div>,
    );
    const island = region('Visibility');
    const image = island.getByRole('img', { name: /^Line chart showing/ });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const box = chartSvg(image.element()).getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + box.top - window.innerHeight + box.height,
      behavior: 'instant',
    });
    await expect.element(bar.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
    const { gsap } = await import('gsap');
    for (let beat = 0; beat < 10; beat++) {
      await vi.advanceTimersByTimeAsync(3000);
      gsap.globalTimeline.totalTime(gsap.globalTimeline.totalTime() + 3);
      await new Promise(requestAnimationFrame);
    }
    expect(panelOf(island)).toEqual({
      fields: ['Text: '],
      pressed: [],
      undo: 'Nothing to undo yet',
    });
    const panel = island.getByRole('region', { name: 'Annotate' });
    const visibleChart = chartSvg(image.element()).getBoundingClientRect();
    expect(visibleChart.top).toBeGreaterThanOrEqual(0);
    expect(visibleChart.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(panel.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight);
    await expect
      .element(island.getByRole('button', { name: 'Nothing to undo yet' }))
      .toBeDisabled();
    await expect.element(panel.getByRole('textbox', { name: 'Text', exact: true })).toBeDisabled();
    expect(currentCaption(bar)).toBe('');
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await playUntil(island.getByRole('button', { name: 'Undo: Highlight Amazon' }), {
      stepMs: 55,
    });
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: ['Text: '],
      undo: 'Undo: Highlight Amazon',
    });
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: [`Text: ${NOTE_TEXT}`],
      undo: MOVE_LABEL,
    });
  });

  it.each([
    [375, 667],
    [360, 640],
  ])('fits the chart, bar and whole panel at %i by %i', async (width, height) => {
    await page.viewport(width, height);
    const input = cdp();
    await input.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    onTestFinished(async () => {
      await input.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000, paddingInline: 20 }}>
        <Island label="Fit" />
      </div>,
    );
    const island = region('Fit');
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const barLocator = island.getByRole('group', { name: 'Demo controls' });
    const image = island.getByRole('img', { name: /^Line chart showing/ });

    // Where the chart crosses the viewport bottom, the bar still docks at the bottom.
    window.scrollTo({
      top: window.scrollY + chartSvg(image.element()).getBoundingClientRect().bottom - height - 20,
      behavior: 'instant',
    });
    await expect.poll(() => barLocator.element().getBoundingClientRect().bottom).toBe(height);
    expect(chartSvg(image.element()).getBoundingClientRect().top).toBeGreaterThan(0);

    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    const replay = barLocator.getByRole('button', { name: 'Replay demo' });
    await playUntil(replay);
    const chart = chartSvg(image.element()).getBoundingClientRect();
    const bar = barLocator.element().getBoundingClientRect();
    expect(replay.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const panel = island
      .getByRole('region', { name: 'Annotate' })
      .element()
      .getBoundingClientRect();
    expect(panel.bottom - chart.top).toBeLessThanOrEqual(640);
    for (const box of [chart, bar, panel]) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
    expect(bar.top).toBe(chart.bottom);
    expect(document.documentElement.scrollWidth).toBe(window.innerWidth);
    const pin = page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
    await expect.element(pin).not.toBeVisible();
    await page.viewport(width, 400);
    scrollPanel(island, panel.top - bar.bottom);
    await expect.element(pin).toBeVisible();
    expect(chartSvg(image.element()).getBoundingClientRect().bottom).toBeLessThan(0);
  });

  it('keeps the note and line targets over their drawn parts after the drop and a redraw', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Targets" />);
    const island = region('Targets');
    await expect.element(liveChart(island)).toBeInTheDocument();
    const endpoint = () => {
      const chart = liveChart(island);
      const svg = chartSvg(chart.element());
      const point = pointAlongLine(
        svg,
        chart.getByLabelText('Amazon: line with 6 data points', { exact: true }).element(),
        1,
      );
      const origin = svg.getBoundingClientRect();
      const box = island
        .getByRole('button', { name: annotateTargetName.point('Amazon') })
        .element()
        .getBoundingClientRect();
      return {
        right: box.left <= origin.left + point.x && box.right >= origin.left + point.x,
        down: box.top <= origin.top + point.y && box.bottom >= origin.top + point.y,
      };
    };
    await expect.poll(endpoint).toEqual({ right: true, down: true });
    await finishDockedRun(island);
    const chart = liveChart(island);
    const chartBox = chartSvg(chart.element()).getBoundingClientRect();
    const barBox = island
      .getByRole('group', { name: 'Demo controls' })
      .element()
      .getBoundingClientRect();
    expect(barBox.top).toBeGreaterThanOrEqual(chartBox.bottom);
    const lineBox = island
      .getByRole('button', { name: annotateTargetName.highlight('Amazon') })
      .element()
      .getBoundingClientRect();
    const line = chart.getByLabelText('Amazon: line with 6 data points', { exact: true }).element();
    const svg = chartSvg(chart.element());
    const origin = svg.getBoundingClientRect();
    expect(
      Array.from({ length: 101 }, (_, index) => pointAlongLine(svg, line, index / 100)).some(
        (point) =>
          lineBox.left <= origin.left + point.x &&
          lineBox.right >= origin.left + point.x &&
          lineBox.top <= origin.top + point.y &&
          lineBox.bottom >= origin.top + point.y,
      ),
    ).toBe(true);
    const target = island.getByRole('button', { name: annotateTargetName.note });
    const coversNote = (text: string) => {
      const note = liveChart(island)
        .getByText(text, { exact: true })
        .element()
        .getBoundingClientRect();
      const box = target.element().getBoundingClientRect();
      return (
        box.left <= note.left + 1 &&
        box.top <= note.top + 1 &&
        box.right >= note.right - 1 &&
        box.bottom >= note.bottom - 1
      );
    };
    await expect.poll(() => coversNote(NOTE_TEXT)).toBe(true);
    await userEvent.fill(
      island.getByRole('textbox', { name: 'Text', exact: true }),
      'Revenue rose',
    );
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => coversNote('Revenue rose')).toBe(true);
    (
      island
        .getByRole('button', { name: annotateTargetName.highlight('Amazon') })
        .element() as HTMLElement
    ).focus();
    await userEvent.keyboard('{Enter}');
    expect(panelOf(island)).toEqual({
      pressed: ['Amazon'],
      fields: ['Text: Revenue rose'],
      undo: `Undo: Edit the note “${NOTE_TEXT}”`,
    });
  });
});

describe('the stacked annotate desk', () => {
  it('keeps the failed chart still and its error above the docked bar', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const measure = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(() => {
        throw new Error('Chart text measurement is unavailable');
      });
    onTestFinished(() => measure.mockRestore());
    await render(<Island label="Failed" />);
    const island = region('Failed');
    await expect.element(island.getByText(LIVE_UNAVAILABLE_TEXT, { exact: true })).toBeVisible();
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(island.getByRole('img')).toBeVisible();
    await expect
      .element(
        island
          .getByRole('group', { name: 'Demo controls' })
          .getByRole('button', { name: /^(Pause|Replay) demo$/ }),
      )
      .toBeVisible();
    // One control, whichever state the run has reached: a slow host may have finished it.
    expect(
      island
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([expect.stringMatching(/^(Pause|Replay) demo$/)]);
    expect(
      island.getByRole('group', { name: 'Demo controls' }).element().getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(
      island.getByText(LIVE_UNAVAILABLE_TEXT, { exact: true }).element().getBoundingClientRect()
        .bottom,
    );
  });
});
