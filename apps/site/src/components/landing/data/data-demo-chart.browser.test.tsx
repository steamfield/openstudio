/**
 * The data demo in Chromium, part one: the played chart, the phone draw and the laptop layout.
 * Real import reader, suggestions and chart drawn through `mountVisualization`; shared fixtures are in data.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '../../../styles/global.css';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { LIVE_UNAVAILABLE_TEXT } from '../../../demo';
import {
  drawingBox,
  expectPhoneBoxAcross40rem,
  holdClock,
  playUntil,
  playUntilReady,
  preferReducedMotion,
  region,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import {
  DATA_EDITED_CSV,
  DATA_PHONE_HEIGHT,
  DATA_SAMPLE_CSV,
  DATA_SOURCE,
  DATA_STILLS,
  DATA_SUBTITLE,
  DATA_TITLE,
} from '../../../landing/data';
import { chartSvg } from '../../../test/chart-svg';
import { DataDemo } from './DataDemo';
import {
  categoryDirection,
  chart,
  chartSize,
  chartText,
  chartTexts,
  dockedDemo,
  playedDemo,
  SAMPLE_SUGGESTIONS,
  seen,
  shownChart,
  showServerRender,
  viewStage,
} from './data.test-support';

/**
 * The chart's text pieces, sorted: a live chart moves its clickable legend out of the
 * artwork, after it, while a still draws the legend in place.
 */
function drawnTexts(demo: Locator): string[] {
  return chartTexts(demo).sort();
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the data demo', () => {
  test('a failed phone draw keeps the short still and editable title fields', async () => {
    await page.viewport(375, 667);
    preferReducedMotion();
    const server = showServerRender('Failed phone still');
    const image = shownChart(server);
    if (!image) throw new Error('The phone still was not rendered.');
    const svg = chartSvg(image).outerHTML;
    const box = chartSize(server);
    expect(box.height).toBe(DATA_PHONE_HEIGHT);
    const before = seen(server);
    server.element().remove();
    const measurement = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(() => {
        throw new Error('Chart text measurement is unavailable');
      });
    onTestFinished(() => measurement.mockRestore());
    await render(
      <section aria-label="Failed phone" style={{ paddingInline: 20 }}>
        <DataDemo>
          <div data-still="compact-phone" dangerouslySetInnerHTML={{ __html: svg }} />
        </DataDemo>
      </section>,
    );
    const demo = region('Failed phone');
    await expect.element(demo.getByText(LIVE_UNAVAILABLE_TEXT, { exact: true })).toBeVisible();
    expect(chartSize(demo)).toEqual(box);
    expect(seen(demo)).toEqual(before);
    await userEvent.fill(
      demo.getByRole('textbox', { name: 'Title', exact: true }),
      'A reader can still edit',
    );
    expect(seen(demo)).toEqual({ ...before, title: 'A reader can still edit' });
    expect(chartSize(demo)).toEqual(box);
  });

  test('after a full play the edited sample draws as Donut with its title, subtitle and source', async () => {
    const error = vi.spyOn(console, 'error');
    holdClock();
    await render(
      <section aria-label="Data beats">
        <DataDemo timing={{ ...FAST_TIMING, perCharacterMs: 40 }} />
      </section>,
    );
    const demo = region('Data beats');
    const advanceUntil = (ready: () => boolean, stepMs = 100) => playUntilReady(ready, { stepMs });
    await advanceUntil(() => seen(demo).text === DATA_SAMPLE_CSV);
    expect(seen(demo).columns).toBe('party is text, seats is a number');
    expect(seen(demo).suggestions).toEqual(
      SAMPLE_SUGGESTIONS.map((entry) => ({ ...entry, picked: false })),
    );
    await advanceUntil(
      () => shownChart(demo)?.getAttribute('aria-label')?.startsWith('Bar chart showing ') ?? false,
    );
    await expect
      .element(chart(demo))
      .toHaveAccessibleName('Bar chart showing What does your data show? (6 data points)');
    await expect
      .element(chart(demo).getByText('What does your data show?', { exact: true }))
      .toBeVisible();
    await expect.poll(() => categoryDirection(demo)).toBe('vertical');
    for (const [party, partial, full] of [
      ['Conservatives', '8', '86'],
      ['Greens', '5', '53'],
    ]) {
      await advanceUntil(() => seen(demo).text.includes(`${party},${partial}\n`), 25);
      await expect
        .element(chart(demo).getByLabelText(`${party}: ${partial}`, { exact: true }))
        .toBeInTheDocument();
      await advanceUntil(() => seen(demo).text.includes(`${party},${full}\n`), 25);
      await expect
        .element(chart(demo).getByLabelText(`${party}: ${full}`, { exact: true }))
        .toBeInTheDocument();
    }
    await advanceUntil(
      () =>
        demo
          .getByRole('button', { name: 'Column', exact: true })
          .element()
          .getAttribute('aria-pressed') === 'true',
    );
    await expect.poll(() => categoryDirection(demo)).toBe('horizontal');
    await expect.element(chart(demo)).toHaveAccessibleName(/^Bar chart showing /);
    await expect
      .element(chart(demo).getByLabelText('Conservatives: 86', { exact: true }))
      .toBeInTheDocument();
    await expect
      .element(chart(demo).getByLabelText('Greens: 53', { exact: true }))
      .toBeInTheDocument();
    await advanceUntil(
      () => shownChart(demo)?.getAttribute('aria-label')?.startsWith('Pie chart showing ') ?? false,
    );
    for (const [key, full] of [
      ['title', DATA_TITLE],
      ['subtitle', DATA_SUBTITLE],
      ['source', DATA_SOURCE],
    ] as const) {
      await advanceUntil(() => (seen(demo)[key]?.length ?? 0) > 3);
      const partial = seen(demo)[key];
      expect(partial).not.toBe(full);
      await expect.element(chart(demo).getByText(partial ?? '', { exact: true })).toBeVisible();
      await advanceUntil(() => seen(demo)[key] === full);
      await expect.poll(() => chartText(demo)).toContain(full);
    }
    await playUntil(demo.getByRole('button', { name: 'Replay demo' }));

    expect(seen(demo)).toEqual({
      tab: 'Paste a table',
      text: DATA_EDITED_CSV,
      columns: 'party is text, seats is a number',
      suggestions: SAMPLE_SUGGESTIONS.map((entry) => ({
        ...entry,
        picked: entry.name === 'Donut',
      })),
      title: DATA_TITLE,
      subtitle: DATA_SUBTITLE,
      source: DATA_SOURCE,
      chart: `Pie chart showing ${DATA_TITLE} with 6 series (Social Democrats, Conservatives, Greens, Liberals, Left Alliance, Independents) (6 data points)`,
    });
    await expect.poll(() => chartText(demo)).toContain(DATA_SUBTITLE);
    await expect.poll(() => chartText(demo)).toContain(DATA_SOURCE);
    expect(error).not.toHaveBeenCalled();
  });

  test.each([
    { width: 375, chartWidth: 301 },
    { width: 360, chartWidth: 286 },
  ])('fits the still inside the tight phone paper at $width pixels', async ({
    width,
    chartWidth,
  }) => {
    await page.viewport(width, 812);
    const server = showServerRender('Tight phone paper');
    expect(chartSize(server)).toEqual({
      width: expect.closeTo(chartWidth, 1),
      height: DATA_PHONE_HEIGHT,
    });
  });

  test('keeps the phone still and live drawing in the same box across 40rem', async () => {
    await page.viewport(375, 667);
    preferReducedMotion();
    const server = showServerRender('Phone still');
    const still = shownChart(server);
    if (!still) throw new Error('No phone still was drawn.');
    const phone = drawingBox(chartSvg(still));
    server.element().remove();
    await render(
      <section aria-label="Phone live" style={{ paddingInline: 20 }}>
        <DataDemo />
      </section>,
    );
    const demo = region('Phone live');
    await expect.element(demo.getByRole('table')).toBeInTheDocument();
    await expect.element(chart(demo)).toBeVisible();
    await expectPhoneBoxAcross40rem(phone, () => chartSvg(chart(demo).element()), drawingBox);
  });

  test('fits the phone chart, bar and three title fields in one screen', async () => {
    const demo = await dockedDemo(375, 667);
    viewStage(demo);
    await playUntil(chart(demo));
    const drawing = chartSvg(chart(demo).element());
    window.scrollBy({ top: drawing.getBoundingClientRect().top, behavior: 'instant' });
    const bar = demo.getByRole('group', { name: 'Demo controls' });
    const top = drawing.getBoundingClientRect().top;
    const fields = ['Title', 'Subtitle', 'Source'].map((name) =>
      demo.getByRole('textbox', { name, exact: true }).element(),
    );
    const bottom = fields.at(-1)?.getBoundingClientRect().bottom;
    expect(bottom).toBeDefined();
    expect((bottom ?? Infinity) - top).toBeLessThanOrEqual(640);
    for (const element of [drawing, bar.element(), ...fields]) {
      const box = element.getBoundingClientRect();
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
  });

  // The contract checks the played state against the server render (case 2) and each target
  // against a reader's query (case 1); this adds the drawing itself, still by still.
  test('the played chart draws the server still’s texts at each still’s size', async () => {
    const demo = await playedDemo('Live data');
    const server = showServerRender('Server data');
    expect(drawnTexts(demo)).toEqual(drawnTexts(server));
    for (const still of DATA_STILLS) {
      await page.viewport(still.id === 'wide' ? 1280 : 390, 900);
      await expect
        .poll(async () => {
          await vi.advanceTimersByTimeAsync(500);
          return chartSize(demo);
        })
        .toEqual({
          width: still.width,
          height: still.id === 'narrow' ? DATA_PHONE_HEIGHT : still.height,
        });
      expect(chartSize(server)).toEqual({
        width: still.width,
        height: still.id === 'narrow' ? DATA_PHONE_HEIGHT : still.height,
      });
      expect(drawnTexts(demo)).toEqual(drawnTexts(server));
    }
  });

  test('the chart sits beside the paste box on a laptop, and between the suggestions and the text fields on a phone', async () => {
    const demo = await playedDemo();
    const box = () =>
      demo.getByRole('textbox', { name: 'Paste a table' }).element().getBoundingClientRect();
    const list = () =>
      demo.getByRole('list', { name: 'Suggested for your data' }).element().getBoundingClientRect();
    const title = () =>
      demo.getByRole('textbox', { name: 'Title' }).element().getBoundingClientRect();
    const drawn = () => chartSvg(chart(demo).element()).getBoundingClientRect();

    expect(drawn().left).toBeGreaterThanOrEqual(box().right);
    expect(drawn().top).toBeLessThan(box().bottom);
    expect(title().top).toBeGreaterThan(list().bottom);

    await page.viewport(390, 900);
    await expect.poll(() => drawn().left).toBeLessThan(box().right);
    expect(drawn().top).toBeGreaterThan(list().bottom);
    await expect.poll(() => drawn().bottom).toBeLessThan(title().top);
  });
});
