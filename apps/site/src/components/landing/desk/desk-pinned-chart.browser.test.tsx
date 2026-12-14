/**
 * The pinned hero chart in Chromium, part three: the pin's redraws, its position against the inspector, narrow phones,
 * taps on the pin, and failed drawings.
 * Real operations, the real chart drawn through `mountVisualization` and the real pointer player, with held timeouts and
 * condition waits as in the other desk files. Shared fixtures are in desk.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
// The page's base styles and tokens, as BaseLayout loads them.
import '../../../styles/global.css';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { LIVE_UNAVAILABLE_TEXT, PINNED_KEYBOARD_SETTLE_MS } from '../../../demo';
import {
  holdClock,
  pinnedChart,
  pinnedDrawing,
  preferReducedMotion,
  region,
} from '../../../demo/test/landing-demo';
import { DESK_TITLE } from '../../../landing/desk';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { chartSvg } from '../../../test/chart-svg';
import { compactSpec } from './compact-spec';
import {
  chart,
  demoControls,
  dockedDesk,
  drawnTitle,
  FINAL_CHART_NAME,
  failChartMeasurement,
  phoneDesk,
  scrollTabsTo,
  seen,
  showChart,
  showInspector,
  titlePattern,
  touchPointer,
} from './desk.test-support';
import { endDesk } from './desk-state';
import { HeroDesk } from './HeroDesk';

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await page.viewport(1280, 900);
});

/**
 * The real static renderer's plot budget for this compact spec at the keyboard's minimum height.
 * @throws {Error} When OpenChart does not produce a plot clip.
 */
function keyboardPlotMinimum(width: number): number {
  const { project } = endDesk();
  const spec = compactSpec(specFor(project, { chromeLayout: 'subtract' }), 120);
  const svg = staticSvg({ ...project, spec }, { width, height: 120, chromeLayout: 'subtract' });
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const clip = document.querySelector('clipPath rect');
  if (!clip) throw new Error('The compact reference drawing has no plot clip.');
  return Number(clip.getAttribute('height'));
}

describe('the pinned hero chart', () => {
  test('at 360 by 640 a three-line title is capped at two with at least 120px of plot and no horizontal scroll', async () => {
    const desk = await phoneDesk(360, 640);
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const title =
      'Amazon now outsells Apple and Meta combined across the entire world in annual revenue';
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), title);
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${title} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );
    const svg = chartSvg(pinnedDrawing().element());
    const titleText = [...svg.querySelectorAll('text')].find((text) =>
      text.textContent?.startsWith('Amazon now'),
    );
    expect(titleText?.querySelectorAll('tspan').length).toBe(2);
    // Where the two lines break depends on the host's font metrics, so compare without spaces:
    // the drawn text is the start of the title, cut short and ended with an ellipsis.
    const drawn = (titleText?.textContent ?? '').replaceAll(' ', '');
    expect(drawn.endsWith('…')).toBe(true);
    expect(drawn.length).toBeLessThan(title.replaceAll(' ', '').length);
    expect(title.replaceAll(' ', '').startsWith(drawn.slice(0, -1))).toBe(true);
    const clip = svg.querySelector('clipPath rect');
    expect(Number(clip?.getAttribute('height'))).toBeGreaterThanOrEqual(120);
    expect(document.documentElement.scrollWidth).toBe(360);
  });

  test('widening past the side-by-side breakpoint removes an inspector-edge pin and stacking can pin it again', async () => {
    const desk = await phoneDesk();
    scrollTabsTo(desk, 284);
    await new Promise(requestAnimationFrame);
    await expect.element(pinnedChart()).not.toBeVisible();
    scrollTabsTo(desk, 282);
    await expect.element(pinnedChart()).toBeVisible();
    // The page's height carries a fraction, so an instant scroll lands within a pixel.
    expect(
      desk.getByRole('tab', { name: 'Chart type' }).element().getBoundingClientRect().top,
    ).toBeCloseTo(282, 0);
    await page.viewport(1280, 900);
    desk.element().style.width = '900px';
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(chart(desk)).toHaveAccessibleName(FINAL_CHART_NAME);
    desk.element().style.width = '335px';
    await page.viewport(375, 812);
    scrollTabsTo(desk, 282);
    await expect.element(pinnedChart()).toBeVisible();
  });

  test('a tap on the pin over Replay leaves the edited project, Title and player status untouched', async () => {
    const desk = await dockedDesk();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    const title = 'These reader edits survive a tap';
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), title);
    await userEvent.keyboard('{Enter}');
    await expect.element(drawnTitle(desk, title)).toBeVisible();
    const replay = desk.getByRole('button', { name: 'Replay demo' });
    await expect.element(replay).toBeInTheDocument();
    const initial = replay.element().getBoundingClientRect();
    window.scrollTo({
      top: initial.top + window.scrollY + initial.height / 2 - 200,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).toBeVisible();
    const before = seen(desk);
    expect(demoControls(desk)).toEqual([{ name: 'Replay demo', inBar: true }]);
    const button = replay.element().getBoundingClientRect();
    const box = pinnedChart().element().getBoundingClientRect();
    const point = {
      x: button.left + button.width / 2 - box.left,
      y: button.top + button.height / 2 - box.top,
    };
    expect(point.x).toBeGreaterThan(0);
    expect(point.x).toBeLessThan(box.width);
    expect(point.y).toBeGreaterThan(0);
    expect(point.y).toBeLessThan(box.height);
    // Skip locator hit checks so this remains a real point click when the pin stops intercepting taps.
    await userEvent.click(pinnedChart(), { position: point, force: true });
    await expect
      .poll(() => ({ project: seen(desk), controls: demoControls(desk) }))
      .toEqual({
        project: before,
        controls: [{ name: 'Replay demo', inBar: true }],
      });
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
  });

  test('keyboard focus reveals a Title field already inside the viewport but covered by the pin', async () => {
    const desk = await phoneDesk();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.click(field);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    const title = field.element().getBoundingClientRect();
    window.scrollTo({ top: title.top + window.scrollY - 180, behavior: 'instant' });
    await expect.element(pinnedChart()).toBeVisible();
    expect(field.element().getBoundingClientRect().top).toBeGreaterThan(0);
    expect(field.element().getBoundingClientRect().bottom).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.element(field).toHaveFocus();
    await expect
      .poll(
        () =>
          field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      )
      .toBeGreaterThanOrEqual(0);
  });

  test('a short page.viewport stands in for the phone keyboard: the pin and focused Title fit, then the chart restores its height', async () => {
    await touchPointer();
    const desk = await phoneDesk(360, 640);
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, DESK_TITLE);
    const chartHeight = () => chartSvg(pinnedDrawing().element()).getBoundingClientRect().height;
    expect(chartHeight()).toBe(256);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    // The reader has scrolled past Title while its neighbour still has focus.
    window.scrollTo({
      top: field.element().getBoundingClientRect().top + window.scrollY - 180,
      behavior: 'instant',
    });
    await page.viewport(360, 400);
    await expect.poll(chartHeight).toBe(200);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.element(field).toHaveFocus();
    // Leaving Title cancels keyboard alignment. Keep focus through the resize
    // until the field has moved under the shorter pin, then tab to the checkbox.
    await page.viewport(360, 320);
    await expect
      .poll(() => ({
        height: chartHeight(),
        gap: Math.round(
          field.element().getBoundingClientRect().top -
            pinnedChart().element().getBoundingClientRect().bottom,
        ),
      }))
      .toEqual({ height: 120, gap: 8 });
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    await expect.poll(chartHeight).toBe(120);
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect.element(pinnedChart()).toBeVisible();
    await expect.poll(chartHeight).toBe(120);
    await expect.element(pinnedDrawing().getByText(titlePattern(DESK_TITLE))).toBeVisible();
    expect(document.activeElement).toBe(field.element());
    const box = pinnedChart().element().getBoundingClientRect();
    const title = field.element().getBoundingClientRect();
    const viewport = window.visualViewport?.height ?? window.innerHeight;
    expect(box.top).toBe(0);
    expect(title.top).toBeGreaterThanOrEqual(box.bottom);
    expect(title.bottom).toBeLessThanOrEqual(viewport);
    expect(box.height + title.height).toBeLessThanOrEqual(viewport);
    const clip = chartSvg(pinnedDrawing().element()).querySelector('clipPath rect');
    const minimum = keyboardPlotMinimum(
      chartSvg(pinnedDrawing().element()).getBoundingClientRect().width,
    );
    // Static SVG rounds coordinates when serializing them; compare the same fractional-pixel precision.
    expect(Math.round(Number(clip?.getAttribute('height')) * 1000)).toBeGreaterThanOrEqual(
      Math.round(minimum * 1000),
    );
    await userEvent.keyboard('{ArrowRight}X');
    await expect
      .poll(() => pinnedDrawing().element().getAttribute('aria-label'))
      .toBe(
        `Line chart showing ${DESK_TITLE}X from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      );
    await expect.element(pinnedDrawing().getByText(titlePattern(`${DESK_TITLE}X`))).toBeVisible();
    await page.viewport(360, 640);
    await expect.poll(chartHeight).toBe(256);
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.element(pinnedChart()).toBeVisible();
    expect(field.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
  });

  test('a failed full chart never draws a pinned chart over the working inspector', async () => {
    failChartMeasurement();
    await page.viewport(375, 812);
    preferReducedMotion();
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await render(
      <section aria-label="Failed phone" className="desk-frame" style={{ marginBlock: 1000 }}>
        <HeroDesk />
      </section>,
    );
    const desk = region('Failed phone');
    await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
    showInspector(desk);
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), 'Still editable');
    await expect
      .element(desk.getByRole('textbox', { name: 'Title' }))
      .toHaveValue('Still editable');
    await expect.element(pinnedChart()).not.toBeInTheDocument();
  });

  test('a compact draw failure hides it, logs once, and leaves the inspector working', async () => {
    const liveContexts = new WeakSet<CanvasRenderingContext2D>();
    const measureText = CanvasRenderingContext2D.prototype.measureText;
    let failNewContexts = false;
    // A pending OpenChart resize can still measure the main chart while the pin first mounts.
    const measurement = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(function (this: CanvasRenderingContext2D, text: string) {
        if (failNewContexts && !liveContexts.has(this))
          throw new Error('Chart text measurement is unavailable');
        liveContexts.add(this);
        return measureText.call(this, text);
      });
    const desk = await phoneDesk();
    const errors: string[] = [];
    const original = console.error;
    vi.spyOn(console, 'error').mockImplementation((message, ...rest) => {
      errors.push(String(message));
      original(message, ...rest);
    });
    // OpenChart redraws the main chart once when its resize observer first reports, outside the
    // mount's error path; let that pass so only the pinned chart draws while measurement fails.
    await expect
      .poll(() => chart(desk).element().closest('[data-oc-render-gen]') !== null)
      .toBe(true);
    failNewContexts = true;
    showInspector(desk);
    await expect
      .poll(() => errors)
      .toEqual(['The pinned hero desk chart did not draw: Chart text measurement is unavailable']);
    await expect.element(pinnedChart()).not.toBeVisible();
    measurement.mockRestore();
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), 'The inspector still works');
    await expect
      .element(chart(desk))
      .toHaveAccessibleName(
        'Line chart showing The inspector still works from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)',
      );
    showChart(desk);
    showInspector(desk);
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(errors).toEqual([
      'The pinned hero desk chart did not draw: Chart text measurement is unavailable',
    ]);
  });
});
