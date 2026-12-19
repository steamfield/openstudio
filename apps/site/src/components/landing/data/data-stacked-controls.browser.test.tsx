/**
 * The stacked data demo in Chromium, part two: controls across Paste and Search, widening, and the laptop bar.
 * Real import reader, suggestions and chart drawn through `mountVisualization`; shared fixtures are in data.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '../../../styles/global.css';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { browserMatches, holdClock, playUntil, region } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import {
  DATA_EDITED_CSV,
  DATA_PICK,
  DATA_SAMPLE_CSV,
  DATA_SOURCE,
  DATA_SUBTITLE,
  DATA_TITLE,
} from '../../../landing/data';
import { chartSvg } from '../../../test/chart-svg';
import { DataDemo } from './DataDemo';
import {
  chart,
  dockedDemo,
  SAMPLE_SUGGESTIONS,
  seen,
  stageOf,
  suggestionsHeight,
  viewStage,
} from './data.test-support';

beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Waits for the browser's real visibility observation before stepping the held clock. */
function stageOutsideViewport(stage: Element): Promise<void> {
  return new Promise((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.at(-1)?.isIntersecting !== false) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(stage);
    onTestFinished(() => observer.disconnect());
  });
}

/** Waits for a painted observation with at least half the island or viewport visible. */
function islandHalfInViewport(island: Element): Promise<void> {
  return new Promise((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (!entry?.isIntersecting) return;
      if (entry.intersectionRatio < 0.5 && entry.intersectionRect.height < window.innerHeight / 2)
        return;
      observer.disconnect();
      resolve();
    });
    observer.observe(island);
    onTestFinished(() => observer.disconnect());
  });
}

describe('the stacked data demo', () => {
  test('waits while only the controls are in view and plays when the chart is half in view', async () => {
    const demo = await dockedDemo();
    const stage = stageOf(demo.getByRole('group', { name: 'Demo controls' }));
    window.scrollBy({
      top: stage.getBoundingClientRect().top - window.innerHeight - 1,
      behavior: 'instant',
    });
    await expect
      .poll(
        () =>
          demo.getByRole('tab', { name: 'Paste a table' }).element().getBoundingClientRect().top,
      )
      .toBeGreaterThanOrEqual(0);
    await stageOutsideViewport(stage);
    await vi.advanceTimersByTimeAsync(10_000);
    await islandHalfInViewport(demo.element());
    // The live chart mounts asynchronously, independently of the visibility observer.
    await expect
      .poll(() => seen(demo))
      .toEqual({
        tab: 'Paste a table',
        text: DATA_SAMPLE_CSV,
        columns: 'party is text, seats is a number',
        suggestions: SAMPLE_SUGGESTIONS.map((entry) => ({
          ...entry,
          picked: entry.name === 'Bar',
        })),
        title: '',
        subtitle: '',
        source: '',
        chart: 'Bar chart showing What does your data show? (6 data points)',
      });
    await expect
      .element(demo.getByRole('list', { name: 'Suggested for your data' }))
      .toBeInTheDocument();
    expect(stage.getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
    viewStage(demo);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return seen(demo).text;
      })
      .not.toBe(DATA_SAMPLE_CSV);
  });

  test.each([false, true])(
    'keeps a full press target joined to the short chart or stuck at the viewport bottom without sideways scroll (coarse: %s)',
    async (coarse) => {
      const input = cdp();
      await input.send('Emulation.setTouchEmulationEnabled', {
        enabled: coarse,
        maxTouchPoints: 2,
      });
      onTestFinished(async () => {
        await input.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      });
      const demo = await dockedDemo(360, 640, coarse);
      viewStage(demo);
      await playUntil(chart(demo));
      const drawing = chartSvg(chart(demo).element());
      const bar = demo.getByRole('group', { name: 'Demo controls' });
      await expect
        .poll(() => bar.element().getBoundingClientRect().bottom)
        .toBe(Math.min(window.innerHeight, stageOf(bar).getBoundingClientRect().bottom));
      expect(drawing.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
      expect(drawing.getBoundingClientRect().top).toBeLessThan(window.innerHeight);
      expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
      expect(
        bar.getByRole('button', { name: 'Pause demo' }).element().getBoundingClientRect().height,
      ).toBe(coarse ? 44 : 32);
    },
  );

  test.each([
    { kind: 'empty', text: '', message: 'Paste a table to see how each column reads.' },
    {
      kind: 'refused',
      text: 'party,seats\nGreens,41,extra',
      message: 'Row 2 has 3 values and the header has 2 columns.',
    },
  ])(
    'releases the reserved space and chart after the reader takes over with an $kind paste',
    async ({ text, message }) => {
      const demo = await dockedDemo();
      viewStage(demo);
      await playUntil(chart(demo));
      const reserved = suggestionsHeight(demo);
      const box = demo.getByRole('textbox', { name: 'Paste a table', exact: true });
      box.element().focus();
      await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}');
      await userEvent.keyboard(text || '{Backspace}');
      await expect.element(demo.getByText(message, { exact: true })).toBeVisible();
      await expect.element(demo.getByRole('button', { name: 'Replay demo' })).toBeInTheDocument();
      expect(suggestionsHeight(demo)).toBeLessThan(reserved);
      expect(seen(demo)).toEqual({
        tab: 'Paste a table',
        text,
        columns: null,
        suggestions: [],
        title: null,
        subtitle: null,
        source: null,
        chart: null,
      });
      await expect.element(chart(demo)).not.toBeInTheDocument();
    },
  );

  test('hides the bar on Search mid-run and offers Replay on returning to Paste', async () => {
    const demo = await dockedDemo();
    viewStage(demo);
    await playUntil(chart(demo));
    const bar = demo.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeVisible();
    demo.getByRole('tab', { name: 'Search public data' }).element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(demo.getByRole('tabpanel', { name: 'Search public data' })).toBeVisible();
    await expect.element(bar).not.toBeInTheDocument();
    expect(demo.getByRole('button', { name: /^(Pause|Play|Replay) demo$/ }).elements()).toEqual([]);
    demo.getByRole('tab', { name: 'Paste a table' }).element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(bar.getByRole('button', { name: 'Replay demo' })).toBeInTheDocument();
    await expect.element(chart(demo)).toBeVisible();
    await expect
      .poll(async () => {
        const top = stageOf(bar).getBoundingClientRect().top;
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return stageOf(bar).getBoundingClientRect().top === top;
      })
      .toBe(true);
    viewStage(demo);
    await islandHalfInViewport(stageOf(bar));
    bar.getByRole('button', { name: 'Replay demo' }).element().focus({ preventScroll: true });
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => seen(demo).text).toBe(DATA_SAMPLE_CSV);
    await playUntil(bar.getByRole('button', { name: 'Replay demo' }));
    expect(seen(demo).text).toBe(DATA_EDITED_CSV);
    expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual([
      DATA_TITLE,
      DATA_SUBTITLE,
      DATA_SOURCE,
    ]);
  });

  test('finishes a run when widened and keeps Replay without reserved space when stacked again', async () => {
    const demo = await dockedDemo();
    viewStage(demo);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return seen(demo).text;
      })
      .not.toBe(DATA_SAMPLE_CSV);
    const bar = demo.getByRole('group', { name: 'Demo controls' });
    const stage = stageOf(bar);
    await expect.element(bar).toBeVisible();
    await page.viewport(1280, 900);
    await expect
      .poll(() => ({
        position: getComputedStyle(stage).position,
        top: getComputedStyle(stage).top,
      }))
      .toEqual({ position: 'sticky', top: '24px' });
    await expect.element(bar).not.toBeInTheDocument();
    await expect.element(demo.getByRole('button', { name: 'Replay demo' })).toBeInTheDocument();
    await expect
      .element(chart(demo))
      .toHaveAccessibleName(
        `Pie chart showing ${DATA_TITLE} with 6 series (Social Democrats, Conservatives, Greens, Liberals, Left Alliance, Independents) (6 data points)`,
      );
    expect(seen(demo)).toEqual({
      tab: 'Paste a table',
      text: DATA_EDITED_CSV,
      columns: 'party is text, seats is a number',
      suggestions: SAMPLE_SUGGESTIONS.map((entry) => ({
        ...entry,
        picked: entry.name === DATA_PICK.name,
      })),
      title: DATA_TITLE,
      subtitle: DATA_SUBTITLE,
      source: DATA_SOURCE,
      chart: `Pie chart showing ${DATA_TITLE} with 6 series (Social Democrats, Conservatives, Greens, Liberals, Left Alliance, Independents) (6 data points)`,
    });
    const columns = demo.getByText('party is text, seats is a number', { exact: true });
    const naturalHeight = columns.element().getBoundingClientRect().height;
    await page.viewport(375, 812);
    await expect.element(bar.getByRole('button', { name: 'Replay demo' })).toBeInTheDocument();
    expect(
      demo
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => bar.element().contains(button)),
    ).toEqual([true]);
    expect(columns.element().getBoundingClientRect().height).toBe(naturalHeight);
  });

  test('keeps the laptop control beside the tabs without reserving suggestions', async () => {
    browserMatches('(pointer: coarse)', false);
    holdClock();
    await render(
      <section aria-label="Laptop data">
        <DataDemo timing={FAST_TIMING} />
      </section>,
    );
    const demo = region('Laptop data');
    await expect.poll(() => seen(demo).text).toBe('');
    await expect
      .element(demo.getByRole('group', { name: 'Demo controls' }))
      .not.toBeInTheDocument();
    const control = demo
      .getByRole('button', { name: 'Pause demo' })
      .element()
      .getBoundingClientRect();
    const tabs = demo
      .getByRole('tablist', { name: 'Ways to start' })
      .element()
      .getBoundingClientRect();
    expect(control.top).toBeLessThan(tabs.bottom);
    expect(control.left).toBeGreaterThanOrEqual(tabs.right);
    const list = demo.getByRole('list', { name: 'Suggested for your data', includeHidden: true });
    expect(list.element().getBoundingClientRect().height).toBe(1);
    expect(list.getByRole('button', { includeHidden: true }).elements()).toEqual([]);
  });
});
