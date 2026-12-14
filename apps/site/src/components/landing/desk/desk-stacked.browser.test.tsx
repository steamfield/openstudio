/**
 * The stacked hero desk in Chromium: the docked demo control, the measured frame, phone fit and widening a running frame.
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
import { COARSE_POINTER_QUERY, NOTHING_TO_UNDO, resolveTarget } from '../../../demo';
import {
  browserMatches,
  drawingBox,
  expectPhoneBoxAcross40rem,
  holdClock,
  pinnedChart,
  playUntil,
  preferReducedMotion,
  recordDockedRun,
  region,
  typedCaptions,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { DESK_TITLE } from '../../../landing/desk';
import { chartSvg } from '../../../test/chart-svg';
import {
  chart,
  colorMap,
  demoControls,
  dockedDesk,
  FINAL_CHART_NAME,
  SAMPLE_TITLE,
  scrollTabsTo,
  seen,
  showChart,
  showServerRender,
  stillsHtml,
  touchPointer,
} from './desk.test-support';
import { HeroDesk } from './HeroDesk';

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the stacked hero desk', () => {
  test('the first demo control is docked while the unrevealed paper lifts beyond its bottom margin', async () => {
    await page.viewport(375, 812);
    onTestFinished(async () => {
      await page.viewport(1280, 900);
      document.documentElement.removeAttribute('data-motion-ready');
    });
    holdClock();
    browserMatches(COARSE_POINTER_QUERY, true);
    document.documentElement.setAttribute('data-motion-ready', '');
    const desk = region('Unrevealed desk');
    const controls: ReturnType<typeof demoControls>[] = [];
    const sample = () => {
      if (!desk.query()) return;
      const next = demoControls(desk);
      if (next.length && JSON.stringify(controls.at(-1)) !== JSON.stringify(next))
        controls.push(next);
    };
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { subtree: true, childList: true });
    onTestFinished(() => observer.disconnect());
    const frameStyle = { width: 335, '--sf-reveal-lift': '24px' };
    await render(
      <section aria-label="Unrevealed desk" className="desk-frame" style={frameStyle} data-reveal>
        <HeroDesk timing={FAST_TIMING}>
          <div dangerouslySetInnerHTML={{ __html: stillsHtml() }} />
        </HeroDesk>
      </section>,
    );
    await expect.element(desk.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
    sample();
    expect(controls).toEqual([[{ name: 'Pause demo', inBar: true }]]);
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeInTheDocument();
    const paper = bar.element().parentElement;
    if (!paper) throw new Error('The desk bar has no paper.');
    const style = getComputedStyle(paper);
    expect(new DOMMatrixReadOnly(style.transform).m42).toBe(24);
    expect(24).toBeGreaterThan(Number.parseFloat(style.marginBottom));
    expect(desk.element().hasAttribute('data-revealed')).toBe(false);
    await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
    await expect.element(chart(desk)).toHaveAccessibleName(new RegExp(SAMPLE_TITLE));
  });

  test('the measured frame puts one control inside the paper and returns it to the inspector at the exact breakpoint', async () => {
    const desk = await dockedDesk(335, { width: 1000, height: 900 });
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: true }]);
    // The role query finds the bar; this assertion checks its required containing block, not a selector.
    expect(bar.element().parentElement?.contains(chart(desk).element())).toBe(true);
    expect(bar.element().parentElement?.lastElementChild?.getAttribute('aria-label')).toBe(
      'Demo controls',
    );
    expect(
      bar
        .element()
        .parentElement?.contains(desk.getByRole('tablist', { name: 'Inspector' }).element()),
    ).toBe(false);
    desk.element().style.width = '900px';
    await expect.element(bar).not.toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: false }]);
    const undo = desk.getByRole('button', { name: NOTHING_TO_UNDO }).element();
    const control = desk.getByRole('button', { name: 'Pause demo' }).element();
    expect(undo.parentElement?.contains(control)).toBe(true);
    expect(control.getBoundingClientRect().left).toBeGreaterThan(
      chart(desk).element().getBoundingClientRect().right,
    );
    desk.element().style.width = '335px';
    await expect.element(bar).toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: true }]);
    // From 64rem the page is not stacked, so a narrow desk column keeps its inspector control.
    await page.viewport(1280, 900);
    await expect.element(bar).not.toBeInTheDocument();
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: false }]);
  });

  test('a full docked run mirrors every caption and keeps the paper top still through reset and live drawing', async () => {
    const desk = await dockedDesk();
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeInTheDocument();
    const run = recordDockedRun(
      bar,
      () =>
        (bar.element().parentElement?.getBoundingClientRect().top ?? 0) -
        desk.element().getBoundingClientRect().top,
    );
    const origin = run.offsets();
    showChart(desk);
    await playUntil(bar.getByRole('button', { name: 'Replay demo' }), { stepMs: 20 });
    await expect.element(chart(desk)).toHaveAccessibleName(FINAL_CHART_NAME);
    expect(run.captions()).toEqual([
      '',
      'Grouped column',
      'Line',
      'Refine',
      `Title ${SAMPLE_TITLE}`,
      ...typedCaptions('Title', DESK_TITLE),
      'Highlight Amazon',
      '',
    ]);
    expect(run.offsets()).toEqual(origin);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return seen(desk);
      })
      .toEqual({
        chart: `Line chart showing ${DESK_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
        colors: colorMap('Amazon'),
        endLabels: [],
        tab: 'Refine',
        chartType: 'Line',
        title: DESK_TITLE,
        highlighted: ['Amazon'],
        undo: 'Undo: Highlight Amazon',
      });
  });

  test('waits with only the inspector or only the chart visible and plays when both are in view', async () => {
    const desk = await dockedDesk(335, { width: 375, height: 667 });
    const drawing = () => chartSvg(chart(desk).element()).getBoundingClientRect();
    const tabs = desk.getByRole('tablist', { name: 'Inspector' });
    const start = {
      chart: `Line chart showing ${SAMPLE_TITLE} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
      colors: colorMap(),
      endLabels: [],
      tab: 'Chart type',
      chartType: 'Line',
      title: SAMPLE_TITLE,
      highlighted: [],
      undo: NOTHING_TO_UNDO,
    };
    const expectWaiting = async () => {
      // The observer reports on a later frame than the scroll, and the arrow travels between beats.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      for (let beat = 0; beat < 10; beat++) {
        await vi.advanceTimersByTimeAsync(3000);
        await new Promise(requestAnimationFrame);
      }
      expect(seen(desk)).toEqual(start);
    };
    tabs.element().scrollIntoView({ block: 'start', behavior: 'instant' });
    await expect.poll(() => drawing().bottom).toBeLessThan(0);
    await expectWaiting();
    window.scrollBy({ top: drawing().bottom - window.innerHeight, behavior: 'instant' });
    expect(drawing().top).toBeGreaterThanOrEqual(0);
    expect(tabs.element().getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
    await expectWaiting();
    showChart(desk);
    await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
  });

  test('at 360 by 640 the running bar sits under the chart with a thumb-sized control and no horizontal scroll', async () => {
    await touchPointer();
    const desk = await dockedDesk(335, { width: 360, height: 640 });
    showChart(desk);
    const bar = desk.getByRole('group', { name: 'Demo controls' });
    await playUntil(bar.getByText('Grouped column', { exact: true }), { stepMs: 20 });
    const drawing = chartSvg(chart(desk).element()).getBoundingClientRect();
    const barBox = bar.element().getBoundingClientRect();
    expect(drawing.top).toBe(30);
    // Main's paper leaves its 12px padding between the SVG and the playbar.
    expect(barBox.top).toBe(drawing.bottom + 12);
    expect(barBox.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(document.documentElement.scrollWidth).toBe(360);
    expect(
      bar.getByRole('button', { name: 'Pause demo' }).element().getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(44);
  });

  test('fits the phone chart, bar and whole panel in one screen', async () => {
    const desk = await dockedDesk(335, { width: 375, height: 667 });
    window.scrollBy({ top: desk.element().getBoundingClientRect().top, behavior: 'instant' });
    await playUntil(desk.getByRole('button', { name: 'Replay demo' }));
    const drawing = chartSvg(chart(desk).element()).getBoundingClientRect();
    const bar = desk
      .getByRole('group', { name: 'Demo controls' })
      .element()
      .getBoundingClientRect();
    const inspector = desk
      .getByRole('tablist', { name: 'Inspector' })
      .element()
      .getBoundingClientRect();
    const bottom = desk.element().getBoundingClientRect().bottom;
    expect(bottom - drawing.top).toBeLessThanOrEqual(640);
    for (const box of [drawing, bar, inspector]) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
    expect(bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(document.documentElement.scrollWidth).toBe(window.innerWidth);
    await expect.element(pinnedChart()).not.toBeVisible();
    await page.viewport(375, 400);
    scrollTabsTo(desk, 0);
    await expect.element(pinnedChart()).toBeVisible();
    expect(chartSvg(chart(desk).element()).getBoundingClientRect().bottom).toBeLessThan(0);
  });

  test('keeps the phone still and live drawing in the same box across 40rem', async () => {
    await page.viewport(375, 667);
    preferReducedMotion();
    const server = showServerRender('Server box', 335);
    const phone = drawingBox(chartSvg(chart(server).element()));
    server.element().remove();
    await render(
      <section aria-label="Live box" className="desk-frame" style={{ width: 335 }}>
        <HeroDesk />
      </section>,
    );
    const desk = region('Live box');
    await expect.element(desk.getByRole('table')).toBeInTheDocument();
    await expect.element(chart(desk)).toBeVisible();
    await expectPhoneBoxAcross40rem(phone, () => chartSvg(chart(desk).element()), drawingBox);
  });

  test('the narrow tablet chart clears the playbar and inspector in portrait and landscape', async () => {
    const desk = await dockedDesk(592, { width: 640, height: 960 });
    showChart(desk);
    const layout = () => {
      const paper = chartSvg(chart(desk).element()).getBoundingClientRect();
      const bar = desk
        .getByRole('group', { name: 'Demo controls' })
        .element()
        .getBoundingClientRect();
      const tabs = desk
        .getByRole('tablist', { name: 'Inspector' })
        .element()
        .getBoundingClientRect();
      return {
        height: paper.height,
        fits:
          paper.bottom <= bar.top &&
          bar.bottom <= tabs.top &&
          bar.bottom - paper.top <= innerHeight,
      };
    };
    await expect.poll(layout).toEqual({ height: 571, fits: true });
    await page.viewport(844, 390);
    await expect.poll(layout).toEqual({ height: 288, fits: true });
  });

  test('stacked panels reserve the taller height and keep inactive controls hidden from readers and target resolution', async () => {
    const desk = await dockedDesk();
    // Take over before the paper enters view: the Refine click below scrolls it in, and the
    // script's first press (on GSAP's real clock) would otherwise land first on a slow host.
    desk.getByRole('tab', { name: 'Chart type' }).element().focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    const panel = (name: string) => desk.getByRole('tabpanel', { name, includeHidden: true });
    const height = () =>
      desk.getByRole('button', { name: NOTHING_TO_UNDO }).element().getBoundingClientRect().bottom -
      desk.getByRole('tablist', { name: 'Inspector' }).element().getBoundingClientRect().top;
    const before = height();
    await expect.element(desk.getByRole('button', { name: 'Grouped column' })).toBeVisible();
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).not.toBeInTheDocument();
    expect(getComputedStyle(panel('Refine').element()).display).toBe('grid');
    expect(getComputedStyle(panel('Refine').element()).visibility).toBe('hidden');
    expect(() => resolveTarget(desk.element(), { role: 'textbox', name: 'Title' })).toThrow();
    await userEvent.click(desk.getByRole('tab', { name: 'Refine' }));
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toBeVisible();
    await expect
      .element(desk.getByRole('button', { name: 'Grouped column' }))
      .not.toBeInTheDocument();
    expect(getComputedStyle(panel('Chart type').element()).visibility).toBe('hidden');
    expect(height()).toBe(before);
    desk.element().style.width = '900px';
    await page.viewport(1280, 900);
    await expect.poll(() => getComputedStyle(panel('Chart type').element()).display).toBe('none');
    await userEvent.click(desk.getByRole('tab', { name: 'Chart type' }));
    await expect.element(desk.getByRole('button', { name: 'Grouped column' })).toBeVisible();
    expect(getComputedStyle(panel('Refine').element()).display).toBe('none');
  });

  test('widening a running frame ends at Replay in the inspector foot with one control throughout', async () => {
    const desk = await dockedDesk(335, { width: 1000, height: 900 });
    showChart(desk);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(20);
        return desk.getByRole('tab', { name: 'Refine', selected: true }).query() !== null;
      })
      .toBe(true);
    const controls: ReturnType<typeof demoControls>[] = [];
    const observer = new MutationObserver(() => controls.push(demoControls(desk)));
    observer.observe(desk.element(), { childList: true, subtree: true });
    onTestFinished(() => observer.disconnect());
    expect(demoControls(desk)).toEqual([{ name: 'Pause demo', inBar: true }]);
    desk.element().style.width = '900px';
    await expect
      .element(desk.getByRole('group', { name: 'Demo controls' }))
      .not.toBeInTheDocument();
    await expect.element(desk.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(demoControls(desk)).toEqual([{ name: 'Replay demo', inBar: false }]);
    expect(controls.every((sample) => sample.length === 1)).toBe(true);
    await expect.element(desk.getByRole('textbox', { name: 'Title' })).toHaveValue(DESK_TITLE);
    await expect.element(desk.getByRole('checkbox', { name: 'Highlight Amazon' })).toBeChecked();
    await expect
      .element(desk.getByRole('button', { name: 'Undo: Highlight Amazon' }))
      .toBeVisible();
    await expect.element(chart(desk)).toHaveAccessibleName(FINAL_CHART_NAME);
  });
});
