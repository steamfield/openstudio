/**
 * The pinned hero chart in Chromium, part two: Title field sizing and focus, redraws as the title is typed, chart type and
 * highlight presses, and the inspector-edge pin.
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
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  LIVE_UNAVAILABLE_TEXT,
  NOTHING_TO_UNDO,
  PINNED_KEYBOARD_SETTLE_MS,
} from '../../../demo';
import {
  browserMatches,
  holdClock,
  pinnedChart,
  pinnedDrawing,
  region,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { DESK_TITLE } from '../../../landing/desk';
import { chartSvg } from '../../../test/chart-svg';
import {
  chart,
  colorMap,
  computed,
  failChartMeasurement,
  phoneDesk,
  SAMPLE_TITLE,
  SERIES,
  scrollTabsTo,
  showChart,
  showInspector,
  stillsHtml,
} from './desk.test-support';
import { HeroDesk } from './HeroDesk';

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await page.viewport(1280, 900);
});

/** The duplicate's full chart description and every series' drawn color. */
function pinnedSeen() {
  const drawing = pinnedDrawing().element();
  return {
    chart: drawing.getAttribute('aria-label'),
    colors: Object.fromEntries(
      SERIES.map((name) => {
        const mark = drawing.querySelector(`[data-series="${name}"] path`);
        const stroke = mark?.getAttribute('stroke');
        return [
          name,
          computed(stroke && stroke !== 'none' ? stroke : (mark?.getAttribute('fill') ?? '')),
        ];
      }),
    ),
  };
}

/** Every active control's viewport position and the page's exact scroll offset. */
function inspectorPosition(desk: Locator) {
  const drawing = chartSvg(chart(desk).element());
  return {
    scrollY: window.scrollY,
    controls: (['tab', 'textbox', 'checkbox', 'button'] as const).flatMap((role) =>
      desk
        .getByRole(role)
        .elements()
        .filter((control) => !drawing.contains(control))
        .map((control) => ({
          name: control.getAttribute('aria-label') ?? control.textContent,
          top: control.getBoundingClientRect().top,
          left: control.getBoundingClientRect().left,
        })),
    ),
  };
}

describe('the pinned hero chart', () => {
  test.each([
    'touch',
    'pointer',
  ] as const)('%s takeover cancels the keyboard window without losing Title focus', async (input) => {
    const session = cdp();
    onTestFinished(async () => {
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    if (input === 'touch') {
      await session.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 1,
      });
    }
    const desk = await phoneDesk(375, 812);
    const field = desk.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Reader title');
    await userEvent.keyboard('{Tab}');
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toHaveFocus();
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 400,
      behavior: 'instant',
    });
    await expect.element(pinnedChart()).not.toBeVisible();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    holdClock();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{ArrowRight}');
    const resized = new Promise<void>((resolve) =>
      viewport.addEventListener('resize', () => resolve(), { once: true }),
    );
    await page.viewport(375, 500);
    await resized;
    await vi.advanceTimersByTimeAsync(250);
    const rect = field.element().getBoundingClientRect();
    const point = { x: rect.left + 10, y: rect.top + 10 };
    if (input === 'touch') {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await session.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        ...point,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      await session.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        ...point,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
    }
    window.scrollBy({
      top: field.element().getBoundingClientRect().top - 430,
      behavior: 'instant',
    });
    viewport.dispatchEvent(new Event('scroll'));
    const before = { scrollY, title: field.element().getBoundingClientRect().top };
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
    expect({ scrollY, title: field.element().getBoundingClientRect().top }).toEqual(before);
    await expect.element(field).toHaveFocus();
    await expect.element(field).toHaveValue('Reader title');
    await expect.element(pinnedChart()).not.toBeVisible();
  });

  test('at 375 by 812 Chart type keeps desktop option gaps and equal panel heights', async () => {
    const desk = await phoneDesk(375, 812);
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    scrollTabsTo(desk, 330);
    const options = ['Line', 'Grouped column', 'Stacked area'].map((name) =>
      desk.getByRole('button', { name, exact: true }),
    );
    const gaps = () => {
      const rects = options.map((option) => option.element().getBoundingClientRect());
      return rects.slice(1).map((rect, index) => rect.top - rects[index].bottom);
    };
    await expect.element(options[0]).toBeVisible();
    const phoneGaps = gaps();
    const height = desk.element().getBoundingClientRect().height;
    const panelHeight = desk
      .getByRole('tabpanel', { name: 'Chart type' })
      .element()
      .getBoundingClientRect().height;
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    expect(
      desk.getByRole('tabpanel', { name: 'Refine' }).element().getBoundingClientRect().height,
    ).toBe(panelHeight);
    expect(desk.element().getBoundingClientRect().height).toBe(height);
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    desk.element().style.width = '900px';
    await page.viewport(1280, 900);
    await expect
      .poll(() => options.map((option) => option.element().getBoundingClientRect().height))
      .toEqual([28, 28, 28]);
    expect(gaps()).toEqual([4, 4]);
    expect(phoneGaps).toEqual(gaps());
  });

  test('coarse pointers give Title exactly 16px while fine pointers keep 14px', async () => {
    const session = cdp();
    onTestFinished(async () => {
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    const desk = await phoneDesk();
    const field = desk.getByRole('textbox', { name: 'Title' });
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(false);
    expect(getComputedStyle(field.element()).fontSize).toBe('14px');
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(true);
    await expect.poll(() => getComputedStyle(field.element()).fontSize).toBe('16px');
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await expect.poll(() => matchMedia(COARSE_POINTER_QUERY).matches).toBe(false);
    await expect.poll(() => getComputedStyle(field.element()).fontSize).toBe('14px');
  });

  test('a focused Title clears keyboard resizes but leaves later viewport scrolling alone', async () => {
    const desk = await phoneDesk(360, 640);
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const field = desk.getByRole('textbox', { name: 'Title' });
    holdClock();
    await userEvent.click(field);
    // Let the focus event's own frame finish before reproducing Safari's later scroll.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    // Safari may scroll after focusin, before reporting the keyboard's viewport size.
    window.scrollBy({ top: field.element().getBoundingClientRect().top - 80, behavior: 'instant' });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(field.element().getBoundingClientRect().top).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
    await page.viewport(360, 320);
    await new Promise(requestAnimationFrame);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect
      .poll(() => ({
        chartHeight: chartSvg(pinnedDrawing().element()).getBoundingClientRect().height,
        below:
          field.element().getBoundingClientRect().top >=
          pinnedChart().element().getBoundingClientRect().bottom,
        inside: field.element().getBoundingClientRect().bottom <= window.innerHeight,
      }))
      .toEqual({ chartHeight: 120, below: true, inside: true });
    await expect.element(field).toHaveFocus();
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('Chromium did not expose its visual viewport.');
    const position = () => ({
      scrollY: window.scrollY,
      title: field.element().getBoundingClientRect().top,
    });
    const checkFrames = async () => {
      const before = position();
      await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS + 1);
      expect(position()).toEqual(before);
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(requestAnimationFrame);
        expect(position()).toEqual(before);
      }
    };
    await checkFrames();
    window.scrollBy({ top: 60, behavior: 'instant' });
    const manual = position();
    await checkFrames();
    expect(field.element().getBoundingClientRect().top).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
    // Viewport panning after the keyboard window closes belongs to the reader.
    viewport.dispatchEvent(new Event('scroll'));
    viewport.dispatchEvent(new Event('scroll'));
    await checkFrames();
    expect(position()).toEqual(manual);
    window.scrollBy({ top: 60, behavior: 'instant' });
    await checkFrames();
    await page.viewport(360, 319);
    await new Promise(requestAnimationFrame);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect
      .poll(
        () =>
          field.element().getBoundingClientRect().top -
          pinnedChart().element().getBoundingClientRect().bottom,
      )
      .toBeGreaterThanOrEqual(0);
    await checkFrames();
    await userEvent.click(pinnedChart(), { position: { x: 5, y: 5 } });
    await expect.element(field).not.toHaveFocus();
    window.scrollBy({ top: 60, behavior: 'instant' });
    await page.viewport(360, 318);
    viewport.dispatchEvent(new Event('scroll'));
    await checkFrames();
    expect(field.element().getBoundingClientRect().top).toBeLessThan(
      pinnedChart().element().getBoundingClientRect().bottom,
    );
  });

  test('typing each Title character redraws the pinned chart at the viewport top and Undo restores it', async () => {
    const desk = await phoneDesk();
    await expect.element(pinnedChart()).not.toBeVisible();
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    expect(pinnedChart().element().getBoundingClientRect().top).toBe(0);
    expect(pinnedChart().element().getBoundingClientRect().width).toBe(
      desk.element().getBoundingClientRect().width - 2,
    );
    expect(pinnedChart().element().getAttribute('aria-hidden')).toBe('true');
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combined$/),
      )
      .toBeVisible();
    await userEvent.click(desk.getByRole('textbox', { name: 'Title' }));
    await userEvent.fill(desk.getByRole('textbox', { name: 'Title' }), 'Pinned title');
    await expect.element(pinnedDrawing().getByText('Pinned title')).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('Pinned titleX')).toBeVisible();
    await userEvent.keyboard('Y');
    await expect.element(pinnedDrawing().getByText('Pinned titleXY')).toBeVisible();
    await userEvent.click(
      desk.getByRole('button', { name: 'Undo: Set the title to “Pinned titleXY”' }),
    );
    await expect
      .element(
        pinnedDrawing().getByText(/^Amazon\s*now\s*outsells\s*Apple\s*and\s*Meta\s*combined$/),
      )
      .toBeVisible();
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
  });

  test('chart type and highlight presses change the pinned artwork', async () => {
    const desk = await phoneDesk();
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    scrollTabsTo(desk, 240);
    await expect.element(pinnedChart()).toBeVisible();
    const description = (kind: string) =>
      `${kind} chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`;
    await expect
      .poll(pinnedSeen)
      .toEqual({ chart: description('Line'), colors: colorMap('Amazon') });
    await userEvent.click(desk.getByRole('button', { name: 'Grouped column' }));
    await expect
      .poll(pinnedSeen)
      .toEqual({ chart: description('Bar'), colors: colorMap('Amazon') });
    scrollTabsTo(desk, 284);
    await expect.element(pinnedChart()).not.toBeVisible();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    showInspector(desk);
    await expect.element(pinnedChart()).toBeVisible();
    await userEvent.click(
      desk.getByRole('group', { name: 'Highlight' }).getByText('Amazon', { exact: true }),
    );
    await expect.poll(pinnedSeen).toEqual({ chart: description('Bar'), colors: colorMap() });
    await userEvent.click(
      desk.getByRole('group', { name: 'Highlight' }).getByText('Apple', { exact: true }),
    );
    await expect.poll(pinnedSeen).toEqual({ chart: description('Bar'), colors: colorMap('Apple') });
  });

  test('the inspector-edge pin leaves controls and scroll untouched with the same bar-to-tab gap as before its first mount', async () => {
    await page.viewport(375, 812);
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    holdClock();
    browserMatches(COARSE_POINTER_QUERY, true);
    const measurement = failChartMeasurement();
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <section aria-label="Phone desk" className="desk-frame" style={{ width: 335 }}>
          <HeroDesk timing={FAST_TIMING}>
            <div dangerouslySetInnerHTML={{ __html: stillsHtml() }} />
          </HeroDesk>
        </section>
      </div>,
    );
    const desk = region('Phone desk');
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    const gap = () =>
      desk.getByRole('tab', { name: 'Chart type' }).element().getBoundingClientRect().top -
      bar.element().getBoundingClientRect().bottom;
    await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
    await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
    // Take over before the paper enters view, so held-clock condition waits cannot start the script.
    desk.getByRole('tab', { name: 'Chart type' }).element().focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    showChart(desk);
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    // The bar is at rest under the full paper; its original margin and border leave 14px.
    await expect.poll(gap).toBe(14);
    const neverMountedGap = gap();
    measurement.mockRestore();
    await userEvent.click(desk.getByRole('button', { name: 'Grouped column' }));
    await expect
      .element(chart(desk))
      .toHaveAccessibleName(new RegExp(`Bar chart showing ${SAMPLE_TITLE}`));
    showChart(desk);
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(gap()).toBe(neverMountedGap);
    scrollTabsTo(desk, 284);
    await new Promise(requestAnimationFrame);
    await expect.element(pinnedChart()).not.toBeVisible();
    scrollTabsTo(desk, 282);
    const beforeAppearance = inspectorPosition(desk);
    await expect.element(pinnedChart()).toBeVisible();
    const boundary = pinnedChart().element().getBoundingClientRect().bottom;
    expect(boundary).toBe(281);
    expect(inspectorPosition(desk)).toEqual(beforeAppearance);
    expect(gap()).toBe(neverMountedGap);
    scrollTabsTo(desk, 284);
    const beforeDisappearance = inspectorPosition(desk);
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(inspectorPosition(desk)).toEqual(beforeDisappearance);
    const bottom = desk.element().getBoundingClientRect().bottom + window.scrollY;
    window.scrollTo({ top: bottom - boundary - 3, behavior: 'instant' });
    await expect.element(pinnedChart()).toBeVisible();
    window.scrollTo({ top: bottom - boundary + 1, behavior: 'instant' });
    await expect.element(pinnedChart()).not.toBeVisible();
  });
});
