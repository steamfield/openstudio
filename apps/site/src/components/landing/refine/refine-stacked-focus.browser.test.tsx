/**
 * The stacked refine desk in Chromium, part two: focus and scroll through a docked selection, option rows and the failed chart.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in refine.test-support.tsx.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, LIVE_UNAVAILABLE_TEXT } from '../../../demo';
import {
  browserMatches,
  finishDockedRun,
  holdClock,
  pinnedChart,
  playUntil,
  recordFocusMoves,
  region,
} from '../../../demo/test/landing-demo';
import { REFINE_TITLE } from '../../../landing/refine';
import { chartSvg } from '../../../test/chart-svg';
import { chartTitled, END_PANEL, Island, panelOf, scrollPanel } from './refine.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

/** Each named target covers the drawn text or series it selects. */
function targetsCoverParts(island: Locator, title: string) {
  const chart = chartTitled(island, title);
  // A wrapped title can also have a line reading “2022”. Only the years
  // sharing the first tick's baseline belong to the horizontal axis.
  const firstYear = chart.getByText('2015', { exact: true }).element().getBoundingClientRect();
  const ticks = chart
    .getByText(/^\d{4}$/)
    .elements()
    .filter((year) => Math.abs(year.getBoundingClientRect().bottom - firstYear.bottom) < 1);
  const parts: [string, Locator[]][] = [
    [
      'Select the title',
      [
        chart.getByText(new RegExp(`^${title.split(' ').slice(0, 2).join('\\s*')}`), {
          exact: true,
        }),
      ],
    ],
    [
      'Select the vertical axis',
      ['10', '20', '30'].map((tick) => chart.getByText(tick, { exact: true })),
    ],
    ['Select the horizontal axis', ticks.map((tick) => page.elementLocator(tick))],
    ...['Oil', 'Natural Gas', 'Coal', 'Renewables', 'Nuclear'].map(
      (series): [string, Locator[]] => [
        `Select ${series}`,
        [chart.getByLabelText(`${series}: line with 8 data points`, { exact: true })],
      ],
    ),
  ];
  const targets = parts.map(([name, drawings]) => {
    const box = island.getByRole('button', { name, exact: true }).element().getBoundingClientRect();
    return {
      name,
      covers: drawings.every((drawing) => {
        const part = drawing.element().getBoundingClientRect();
        return (
          box.left <= part.left + 1 &&
          box.top <= part.top + 1 &&
          box.right >= part.right - 1 &&
          box.bottom >= part.bottom - 1
        );
      }),
    };
  });
  return {
    horizontalTicks: ticks.map((tick) => tick.textContent),
    targets,
  };
}

describe('the stacked refine desk', () => {
  it('keeps page-body focus and scroll through a docked selection and playback', async () => {
    await page.viewport(375, 667);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000, paddingInline: 20 }}>
        <Island label="Body focus" />
      </div>,
    );
    const island = region('Body focus');
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const position = () => ({
      active: document.activeElement?.tagName,
      x: window.scrollX,
      y: window.scrollY,
    });
    expect(position()).toEqual({ active: 'BODY', x: 0, y: 0 });
    const focus = recordFocusMoves();
    onTestFinished(focus.stop);
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await finishDockedRun(island);
    expect({
      ...position(),
      panel: panelOf(island),
      focusMoves: focus.moves(),
      bodyTabIndex: document.body.getAttribute('tabindex'),
    }).toEqual({
      active: 'BODY',
      x: 0,
      y: 1000,
      panel: END_PANEL,
      focusMoves: [],
      bodyTabIndex: null,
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
      .getByRole('region', { name: 'Fields for the selected part' })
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

  it.each([
    { width: 375, horizontalTicks: ['2015', '2018', '2022'] },
    { width: 768, horizontalTicks: ['2015', '2017', '2019', '2021', '2022'] },
  ])(
    'keeps the targets over the drawn parts after a docked run and a title redraw at $width px',
    async ({ width, horizontalTicks }) => {
      await page.viewport(width, 812);
      browserMatches(COARSE_POINTER_QUERY, true);
      holdClock();
      await render(<Island label="Targets" />);
      const island = region('Targets');
      await finishDockedRun(island);
      const target = island.getByRole('button', { name: 'Select the title', exact: true });
      const expectedTargets = [
        'Select the title',
        'Select the vertical axis',
        'Select the horizontal axis',
        'Select Oil',
        'Select Natural Gas',
        'Select Coal',
        'Select Renewables',
        'Select Nuclear',
      ].map((name) => ({ name, covers: true }));
      const expected = {
        horizontalTicks,
        targets: expectedTargets,
      };
      await expect.poll(() => targetsCoverParts(island, REFINE_TITLE)).toEqual(expected);
      const chart = chartTitled(island, REFINE_TITLE);
      const chartBox = chartSvg(chart.element()).getBoundingClientRect();
      const barBox = island
        .getByRole('group', { name: 'Demo controls' })
        .element()
        .getBoundingClientRect();
      expect(barBox.top).toBeGreaterThanOrEqual(chartBox.bottom);
      (target.element() as HTMLElement).focus();
      await userEvent.keyboard('{Enter}');
      await expect
        .element(island.getByRole('textbox', { name: 'Title', exact: true }))
        .toHaveValue(REFINE_TITLE);
      await userEvent.fill(
        island.getByRole('textbox', { name: 'Title', exact: true }),
        'Renewables are growing across the entire world primary energy mix',
      );
      await userEvent.keyboard('{Enter}');
      await expect
        .element(
          chartTitled(island, 'Renewables are growing across the entire world primary energy mix'),
        )
        .toBeVisible();
      await expect
        .poll(() =>
          targetsCoverParts(
            island,
            'Renewables are growing across the entire world primary energy mix',
          ),
        )
        .toEqual(expected);
    },
  );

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
