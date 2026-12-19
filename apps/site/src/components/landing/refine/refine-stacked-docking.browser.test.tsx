/**
 * The stacked refine desk in Chromium, part one: part targets, phone box, wide and phone panels, docking and captions.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in refine.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY } from '../../../demo';
import {
  browserMatches,
  currentCaption,
  drawingBox,
  expectPhoneBoxAcross40rem,
  finishDockedRun,
  holdClock,
  playUntil,
  preferReducedMotion,
  recordDockedRun,
  region,
  stageOffset,
  typedCaptions,
} from '../../../demo/test/landing-demo';
import {
  REFINE_AXIS_TITLE,
  REFINE_CHART_SIZES,
  REFINE_PHONE_HEIGHT,
  REFINE_TITLE,
} from '../../../landing/refine';
import { chartSvg } from '../../../test/chart-svg';
import { AXIS_LABEL, END_PANEL, Island, panelOf, SAMPLE_TITLE } from './refine.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the stacked refine desk', () => {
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
    // The layout read above starts loading the still's Inter faces. The live chart waits for its
    // faces before drawing, so measure the still in them too, not in the host's fallback face.
    await document.fonts.ready;
    const phone = drawingBox(chartSvg(still));
    expect(phone.intrinsicHeight).toBe(REFINE_PHONE_HEIGHT);
    const box = chartSvg(still).getBoundingClientRect();
    const stillTitle = page
      .elementLocator(still)
      .getByText(/^Renewables\s*reached/)
      .element()
      .getBoundingClientRect();
    const titleTop = stillTitle.top - box.top;
    const stillAxis = page
      .elementLocator(still)
      .getByText(/^Share\s*of\s*world/)
      .element()
      .getBoundingClientRect();
    const horizontalAxisTitle = stillAxis.width > stillAxis.height;
    server.remove();
    await render(
      <div style={{ paddingInline: 20 }}>
        <Island label="Live box" />
      </div>,
    );
    const island = region('Live box');
    const chart = island.getByRole('img', { name: /^Line chart showing/ });
    await expect.element(island.getByRole('table')).toBeInTheDocument();
    await expect.element(chart).toBeVisible();
    await expect.poll(() => drawingBox(chartSvg(chart.element()))).toEqual(phone);
    const liveAxis = chart
      .getByText(/^Share\s*of\s*world/)
      .element()
      .getBoundingClientRect();
    expect(liveAxis.width > liveAxis.height).toBe(horizontalAxisTitle);
    const liveTitle = chart
      .getByText(/^Renewables\s*reached/)
      .element()
      .getBoundingClientRect();
    expect(liveTitle.top - chartSvg(chart.element()).getBoundingClientRect().top).toBeCloseTo(
      titleTop,
      1,
    );
    expect(liveTitle.height).toBeCloseTo(stillTitle.height, 1);
    await expectPhoneBoxAcross40rem(phone, () => chartSvg(chart.element()), drawingBox);
  });

  it('spends extra phone height on the plotted lines and shows the full headline', async () => {
    await page.viewport(390, 676);
    preferReducedMotion();
    await render(
      <div style={{ paddingInline: 20 }}>
        <Island label="Responsive plot" />
      </div>,
    );
    const island = region('Responsive plot');
    await expect.element(island.getByRole('table')).toBeInTheDocument();
    const chart = island.getByRole('img', { name: /^Line chart showing/ });
    const read = () => {
      const y = (tick: string) =>
        chart.getByText(tick, { exact: true }).element().getBoundingClientRect().y;
      const title = chart.getByText(/^Renewables reached/).element();
      return {
        title: title.closest('text')?.textContent?.replace(/\s/g, ''),
        height: chartSvg(chart.element()).getBoundingClientRect().height,
        span: y('10') - y('30'),
      };
    };
    const title = REFINE_TITLE.replace(/\s/g, '');
    await expect.poll(read).toEqual({ title, height: 340, span: expect.any(Number) });
    const short = read();
    expect(short.span).toBeGreaterThan(90);
    await page.viewport(390, 844);
    await expect.poll(() => read().height).toBe(416);
    expect(read().span).toBeGreaterThan(short.span + 40);
    await page.viewport(390, 676);
    await expect.poll(read).toEqual(short);
  });

  it('keeps the phone inspector filled at one height for text, Highlight and a cleared selection', async () => {
    await page.viewport(375, 812);
    preferReducedMotion();
    await render(<Island label="Phone fields" />);
    const island = region('Phone fields');
    const panel = island.getByRole('region', { name: 'Fields for the selected part' });
    const title = island.getByRole('button', { name: 'Select the title', exact: true });
    await expect.element(title).toBeVisible();
    title.element().focus();
    await userEvent.keyboard('{Enter}');
    await expect
      .element(island.getByRole('textbox', { name: 'Title', exact: true }))
      .toHaveValue(REFINE_TITLE);
    const height = panel.element().getBoundingClientRect().height;
    island.getByRole('button', { name: 'Select Renewables', exact: true }).element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(panel.getByText('Highlight', { exact: true })).toBeVisible();
    await expect.poll(() => panel.element().getBoundingClientRect().height).toBe(height);
    expect(panelOf(island)).toEqual({
      heading: 'Renewables',
      fields: [],
      pressed: ['Renewables'],
      undo: AXIS_LABEL,
    });
    title.element().focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{Escape}');
    await expect
      .element(island.getByRole('textbox', { name: 'Title', exact: true }))
      .toHaveValue(REFINE_TITLE);
    await expect.poll(() => panel.element().getBoundingClientRect().height).toBe(height);
    expect(panelOf(island)).toEqual({
      heading: 'Title',
      fields: [`Title: ${REFINE_TITLE}`],
      pressed: [],
      undo: AXIS_LABEL,
    });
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
      const panel = island.getByRole('region', { name: 'Fields for the selected part' });
      await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
      await expect
        .poll(async () => {
          await vi.advanceTimersByTimeAsync(55);
          const title = island.getByRole('textbox', { name: 'Title' }).query();
          return (
            title instanceof HTMLInputElement &&
            title.value !== SAMPLE_TITLE &&
            REFINE_TITLE.startsWith(title.value)
          );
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
      expect(panelOf(island)).toEqual(END_PANEL);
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
        (chartSvg(chart.element()).getBoundingClientRect().width * REFINE_CHART_SIZES.drawn.wide) /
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
      'Select the title',
      ...typedCaptions('Title', REFINE_TITLE),
      'Select the vertical axis',
      ...typedCaptions('Y axis title', REFINE_AXIS_TITLE),
      '',
    ]);
    expect(run.offsets()).toEqual(origin);
    expect(panelOf(island)).toEqual(END_PANEL);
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
      heading: 'Title',
      fields: [`Title: ${SAMPLE_TITLE}`],
      pressed: [],
      undo: 'Nothing to undo yet',
    });
    const panel = island.getByRole('region', { name: 'Fields for the selected part' });
    const visibleChart = chartSvg(image.element()).getBoundingClientRect();
    expect(visibleChart.top).toBeGreaterThanOrEqual(0);
    expect(visibleChart.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(panel.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight);
    await expect
      .element(island.getByRole('button', { name: 'Nothing to undo yet' }))
      .toBeDisabled();
    expect(currentCaption(bar)).toBe('');
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    expect(panelOf(island)).toEqual(END_PANEL);
  });
});
