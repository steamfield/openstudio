/**
 * The stacked data demo in Chromium, part one: docking, suggestions height, captions and entrance waits.
 * Real import reader, suggestions and chart drawn through `mountVisualization`; shared fixtures are in data.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '../../../styles/global.css';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { playUntil, recordDockedRun, typedCaptions } from '../../../demo/test/landing-demo';
import {
  DATA_EDITED_CSV,
  DATA_EDITS,
  DATA_PICK,
  DATA_SAMPLE_CSV,
  DATA_SOURCE,
  DATA_SUBTITLE,
  DATA_TITLE,
} from '../../../landing/data';
import { chartSvg } from '../../../test/chart-svg';
import {
  chart,
  chartSize,
  dockedDemo,
  SAMPLE_SUGGESTIONS,
  seen,
  shownChart,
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

describe('the stacked data demo', () => {
  test.each([
    { layout: 'phone', width: 375, fixed: true },
    { layout: 'stacked tablet', width: 768, fixed: false },
  ])('fits a reader’s table in the $layout chart box', async ({ width, fixed }) => {
    const demo = await dockedDemo(width);
    await expect.element(chart(demo)).toBeVisible();
    const reservedHeight = chartSize(demo).height;
    const csv = [
      'category,value',
      ...Array.from({ length: 40 }, (_, i) => `Category ${i + 1},${i + 1}`),
    ].join('\n');
    await userEvent.click(demo.getByRole('textbox', { name: 'Paste a table', exact: true }));
    await userEvent.fill(demo.getByRole('textbox', { name: 'Paste a table', exact: true }), csv);
    await userEvent.click(demo.getByRole('button', { name: 'Bar', exact: true }));
    await expect
      .element(chart(demo))
      .toHaveAccessibleName('Bar chart showing What does your data show? (40 data points)');
    await expect
      .element(demo.getByRole('textbox', { name: 'Paste a table', exact: true }))
      .toHaveValue(csv);
    if (fixed) {
      expect(reservedHeight).toBe(400);
      await expect.poll(() => chartSize(demo).height).toBe(reservedHeight);
    } else await expect.poll(() => chartSize(demo).height).not.toBe(reservedHeight);
    await expect
      .poll(() => {
        const image = shownChart(demo);
        if (!image) throw new Error('The reader’s chart has not drawn.');
        return (
          demo
            .getByRole('textbox', { name: 'Title', exact: true })
            .element()
            .getBoundingClientRect().top - chartSvg(image).getBoundingClientRect().bottom
        );
      })
      .toBeGreaterThanOrEqual(24);
  });

  test('remeasures natural suggestion height at a different docked width through Replay', async () => {
    const demo = await dockedDemo();
    const bar = demo.getByRole('group', { name: 'Demo controls' });
    const list = demo.getByRole('list', { name: 'Suggested for your data', includeHidden: true });
    viewStage(demo);
    await playUntil(bar.getByRole('button', { name: 'Replay demo' }));
    const narrowHeight = list.element().getBoundingClientRect().height;
    await page.viewport(812, 812);
    const block = list.element();
    const minimum = block.style.minHeight;
    block.style.minHeight = '';
    const naturalHeight = block.getBoundingClientRect().height;
    block.style.minHeight = minimum;
    expect(naturalHeight).toBeLessThan(narrowHeight);
    bar.getByRole('button', { name: 'Replay demo' }).element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => seen(demo).text).toBe(DATA_SAMPLE_CSV);
    expect(list.element().getBoundingClientRect().height).toBe(naturalHeight);
    expect(seen(demo).suggestions).toEqual(
      SAMPLE_SUGGESTIONS.map((entry) => ({ ...entry, picked: entry.name === 'Bar' })),
    );
  });

  test('keeps the filled sample when the reader taps the paste box while waiting', async () => {
    const demo = await dockedDemo();
    const before = seen(demo);
    const height = suggestionsHeight(demo);
    await expect.element(chart(demo)).toBeVisible();
    await userEvent.click(demo.getByRole('textbox', { name: 'Paste a table', exact: true }));
    await expect.element(demo.getByRole('button', { name: 'Replay demo' })).toBeInTheDocument();
    expect(seen(demo)).toEqual(before);
    expect(suggestionsHeight(demo)).toBe(height);
  });

  test.each([375, 1280])(
    'suggestions stay visible for the filled phone and enter with the empty desktop sample at %ipx',
    async (width) => {
      document.documentElement.setAttribute('data-motion-ready', '');
      onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
      const demo = await dockedDemo(width);
      const list = demo.getByRole('list', { name: 'Suggested for your data', includeHidden: true });
      if (width === 375) {
        await expect
          .poll(() =>
            list
              .getByRole('listitem', { includeHidden: true })
              .elements()
              .map((row) => getComputedStyle(row).opacity),
          )
          .toEqual(['1', '1', '1']);
      }
      let arrival: { names: (string | null)[]; opacities: string[] } | null = null;
      const observer = new MutationObserver(() => {
        if (arrival || seen(demo).text !== DATA_SAMPLE_CSV) return;
        arrival = {
          names: list
            .getByRole('button', { includeHidden: true })
            .elements()
            .map((button) => button.textContent),
          opacities: list
            .getByRole('listitem', { includeHidden: true })
            .elements()
            .map((row) => getComputedStyle(row).opacity),
        };
      });
      observer.observe(demo.getByRole('tabpanel', { name: 'Paste a table' }).element(), {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      onTestFinished(() => observer.disconnect());
      if (width === 375) viewStage(demo);
      else demo.element().scrollIntoView({ block: 'start', behavior: 'instant' });
      await expect
        .poll(async () => {
          await vi.advanceTimersByTimeAsync(100);
          return arrival;
        })
        .not.toBeNull();
      expect(arrival).toEqual({
        names: ['Bar', 'Column', 'Donut'],
        opacities: width === 375 ? ['1', '1', '1'] : ['0', '0', '0'],
      });
    },
  );

  test('docks its only control inside the chart block and reserves the sample suggestions at the start', async () => {
    const demo = await dockedDemo();
    const bar = demo.getByRole('group', { name: 'Demo controls' });
    const stage = stageOf(bar);
    await expect.element(bar.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
    expect(
      demo
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => bar.element().contains(button)),
    ).toEqual([true]);
    expect(stage.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      demo
        .getByRole('list', { name: 'Suggested for your data', includeHidden: true })
        .element()
        .getBoundingClientRect().bottom,
    );
    const startHeight = suggestionsHeight(demo);
    viewStage(demo);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return seen(demo).text;
      })
      .toBe(DATA_SAMPLE_CSV);
    expect(seen(demo).suggestions).toEqual(
      SAMPLE_SUGGESTIONS.map((entry) => ({ ...entry, picked: entry.name === 'Bar' })),
    );
    expect(suggestionsHeight(demo)).toBe(startHeight);
  });

  test('shows every script caption in order and keeps the chart top fixed throughout a full docked run', async () => {
    const demo = await dockedDemo();
    const bar = demo.getByRole('group', { name: 'Demo controls' });
    const stage = stageOf(bar);
    const run = recordDockedRun(
      bar,
      () => stage.getBoundingClientRect().top - demo.element().getBoundingClientRect().top,
    );
    const origin = run.offsets();
    viewStage(demo);
    await playUntil(bar.getByRole('button', { name: 'Replay demo' }), { stepMs: 20 });
    expect(run.captions()).toEqual([
      '',
      'Use the sample table',
      'Bar',
      ...DATA_EDITS.flatMap(({ party, seats }) => typedCaptions(party, seats)),
      'Column',
      DATA_PICK.name,
      ...typedCaptions('Title', DATA_TITLE),
      ...typedCaptions('Subtitle', DATA_SUBTITLE),
      ...typedCaptions('Source', DATA_SOURCE),
      '',
    ]);
    expect(run.offsets()).toEqual(origin);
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
  });
});
