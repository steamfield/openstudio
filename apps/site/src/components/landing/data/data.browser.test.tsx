/**
 * The data demo in Chromium: core's real import reader, column profile,
 * suggestions and `chartType.choose`, the real chart drawn through
 * `mountVisualization`, and the real pointer player running the section's
 * script. Timeouts are held (the player's clock) and the test moves them on,
 * so the script's waits cost no real time. Inter and the site's base styles
 * load as they do on the page, so the paper lays out at its real width and the
 * live chart sets its text as the stills do.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '../../../styles/global.css';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry, LIVE_UNAVAILABLE_TEXT, resolveTarget } from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
  recordBarCaptions,
  region,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import {
  DATA_EDITED_CSV,
  DATA_EDITS,
  DATA_PHONE_HEIGHT,
  DATA_PICK,
  DATA_SAMPLE_CSV,
  DATA_SCRIPT,
  DATA_SOURCE,
  DATA_STILLS,
  DATA_SUBTITLE,
  DATA_TITLE,
} from '../../../landing/data';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { staticSvg } from '../../../lib/studio-demo';
import { chartSvg } from '../../../test/chart-svg';
import { DATA_PHONE_STILL, DataDemo } from './DataDemo';
import { endDataProject } from './data-state';

const TARGETS = DATA_SCRIPT.flatMap((step) => ('target' in step ? [step.target] : []));
const SAMPLE_SUGGESTIONS = [
  { name: 'Bar', reason: 'Compares seats by party, with room for long names' },
  { name: 'Column', reason: 'Compares seats by party in upright columns' },
  { name: 'Donut', reason: 'Shows each party’s share of all seats' },
];

/** The chart on the paper: the live one once drawn, the build-time one before. */
function chart(demo: Locator): Locator {
  return demo.getByRole('img', { name: /^\w[\w ]* chart showing / });
}

/**
 * The chart a reader sees on the paper, live or still. includeHidden: the
 * server markup is inert until it hydrates; of its stills, the one the
 * paper's width shows is the one with a size.
 */
function shownChart(demo: Locator): Element | null {
  return (
    demo
      .getByRole('img', { name: /^\w[\w ]* chart showing /, includeHidden: true })
      .elements()
      .find((drawing) => chartSvg(drawing).getBoundingClientRect().width > 0) ?? null
  );
}

/** What a reader sees in the Paste tab: the box, the column types, each suggestion with its reason and state, the chart. */
function seen(demo: Locator) {
  // includeHidden: the server markup is inert until it hydrates, and is still what a reader sees.
  const suggestions = demo.getByRole('list', {
    name: 'Suggested for your data',
    includeHidden: true,
  });
  return {
    tab: demo.getByRole('tab', { selected: true }).element().textContent,
    text: (
      demo
        .getByRole('textbox', { name: 'Paste a table', includeHidden: true })
        .element() as HTMLTextAreaElement
    ).value,
    columns: demo.getByText(/ is (text|a number|a date)/).query()?.textContent ?? null,
    suggestions: suggestions
      .getByRole('button', { includeHidden: true })
      .elements()
      .map((button) => ({
        name: button.textContent,
        reason: button.getAttribute('aria-describedby')
          ? document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent
          : null,
        picked: button.getAttribute('aria-pressed') === 'true',
      })),
    title:
      (
        demo
          .getByRole('textbox', { name: 'Title', includeHidden: true })
          .query() as HTMLInputElement | null
      )?.value ?? null,
    subtitle:
      (
        demo
          .getByRole('textbox', { name: 'Subtitle', includeHidden: true })
          .query() as HTMLInputElement | null
      )?.value ?? null,
    source:
      (
        demo
          .getByRole('textbox', { name: 'Source', includeHidden: true })
          .query() as HTMLInputElement | null
      )?.value ?? null,
    chart: shownChart(demo)?.getAttribute('aria-label') ?? null,
  };
}

/** Every piece of text the chart on the paper draws, in document order, with spacing evened out. */
function chartTexts(demo: Locator): string[] {
  const drawing = shownChart(demo);
  return [...(drawing ? chartSvg(drawing).querySelectorAll('text') : [])].map((text) =>
    (text.querySelector('tspan')
      ? [...text.querySelectorAll('tspan')].map((line) => line.textContent).join(' ')
      : (text.textContent ?? '')
    ).replace(/\s+/g, ' '),
  );
}

/** The chart's text as one string, in document order. */
function chartText(demo: Locator): string {
  return chartTexts(demo).join(' ').replace(/\s+/g, ' ');
}

/**
 * The chart's text pieces, sorted: a live chart moves its clickable legend out of the
 * artwork, after it, while a still draws the legend in place.
 */
function drawnTexts(demo: Locator): string[] {
  return chartTexts(demo).sort();
}

/** Categories run down the page in Bar and across the page in Column. */
function categoryDirection(demo: Locator): 'horizontal' | 'vertical' {
  const first = chart(demo)
    .getByText('Social Democrats', { exact: true })
    .element()
    .getBoundingClientRect();
  const last = chart(demo)
    .getByText('Independents', { exact: true })
    .element()
    .getBoundingClientRect();
  const dx = (last.left + last.right - first.left - first.right) / 2;
  const dy = (last.top + last.bottom - first.top - first.bottom) / 2;
  return Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
}

/** The chart's drawn size in CSS pixels, its height rounded to the still's whole pixels. */
function chartSize(demo: Locator) {
  const drawing = shownChart(demo);
  const { width, height } = drawing
    ? chartSvg(drawing).getBoundingClientRect()
    : { width: 0, height: 0 };
  return { width, height: Math.round(height) };
}

/** Renders a live demo and waits until its script has played to the end and the chart has drawn. */
async function playedDemo(label = 'Data demo') {
  holdClock();
  await render(
    <section aria-label={label} style={{ paddingInline: 20 }}>
      <DataDemo timing={FAST_TIMING} />
    </section>,
  );
  const demo = region(label);
  await playUntil(demo.getByRole('button', { name: 'Replay demo' }));
  await expect.element(chart(demo)).toHaveAccessibleName(new RegExp(DATA_TITLE));
  return demo;
}

/** The island's server markup with the build-time chart in its slot, as Data.astro renders it, unhydrated. */
function showServerRender(label: string): Locator {
  const project = endDataProject();
  const stills =
    DATA_STILLS.map(
      ({ id, width, height }) =>
        `<div data-still="${id}">${staticSvg(project, { width, height, idPrefix: `data-${id}` })}</div>`,
    ).join('') +
    `<div data-still="phone">${staticSvg(project, { width: DATA_PHONE_STILL.width, height: DATA_PHONE_STILL.height, chromeLayout: 'subtract', idPrefix: 'data-phone' })}</div>` +
    `<div data-still="compact-phone">${staticSvg(project, { width: DATA_PHONE_STILL.width, height: DATA_PHONE_HEIGHT, chromeLayout: 'subtract', idPrefix: 'data-compact-phone' })}</div>`;
  const slot = 'BUILD_TIME_SVG';
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label={label} style={{ paddingInline: 20 }}>
      <DataDemo>{slot}</DataDemo>
    </section>,
  ).replace(slot, stills);
  document.body.append(host);
  onTestFinished(() => host.remove());
  return region(label);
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
    const advanceUntil = async (ready: () => boolean, ms = 100) => {
      await expect
        .poll(async () => {
          await vi.advanceTimersByTimeAsync(ms);
          return ready();
        })
        .toBe(true);
    };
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
    const stillSvg = chartSvg(still);
    const stillBox = stillSvg.getBoundingClientRect();
    const intrinsicHeight = stillSvg.viewBox.baseVal.height;
    server.element().remove();
    await render(
      <section aria-label="Phone live" style={{ paddingInline: 20 }}>
        <DataDemo />
      </section>,
    );
    const demo = region('Phone live');
    await expect.element(demo.getByRole('table')).toBeInTheDocument();
    await expect.element(chart(demo)).toBeVisible();
    const measured = () => {
      const svg = chartSvg(chart(demo).element());
      const box = svg.getBoundingClientRect();
      return { width: box.width, height: box.height, intrinsicHeight: svg.viewBox.baseVal.height };
    };
    await expect
      .poll(measured)
      .toEqual({ width: stillBox.width, height: stillBox.height, intrinsicHeight });
    const phone = measured();
    await page.viewport(768, 900);
    await expect.poll(() => measured().height).toBeGreaterThan(phone.height);
    await page.viewport(375, 667);
    await expect.poll(measured).toEqual(phone);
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

  test('the end state equals the server render, drawn at the same size, and every script target resolves to the control a reader finds', async () => {
    const demo = await playedDemo('Live data');
    const server = showServerRender('Server data');
    expect(seen(demo)).toEqual(seen(server));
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

    const root = demo.element();
    for (const target of TARGETS) {
      const byRole = demo.getByRole(target.role as 'button', { name: target.name, exact: true });
      expect(resolveTarget(root, target)).toBe(byRole.element());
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

  test('text input draws immediately and cell edits retain every chart field', async () => {
    const error = vi.spyOn(console, 'error');
    const demo = await playedDemo();
    for (const [name, partial, full] of [
      ['Title', 'Seats', 'Seats by party'],
      ['Subtitle', 'Fictional', 'Fictional parliament'],
      ['Source', 'Demo', 'Demo data only'],
    ]) {
      const field = demo.getByRole('textbox', { name, exact: true });
      await userEvent.fill(field, partial);
      await expect.element(chart(demo).getByText(partial, { exact: true })).toBeVisible();
      await userEvent.fill(field, full);
      await userEvent.keyboard('{Enter}');
      await userEvent.click(demo.getByRole('textbox', { name: 'Paste a table' }));
      await expect.poll(() => chartText(demo)).toContain(full);
    }
    const box = demo.getByRole('textbox', { name: 'Paste a table' });
    await userEvent.fill(box, DATA_EDITED_CSV.replace('Conservatives,86', 'Conservatives,'));
    await expect
      .element(chart(demo))
      .toHaveAccessibleName(
        'Pie chart showing Seats by party with 6 series (Social Democrats, Conservatives, Greens, Liberals, Left Alliance, Independents) (6 data points)',
      );
    await userEvent.fill(box, DATA_EDITED_CSV.replace('Conservatives,86', 'Conservatives,invalid'));
    await expect.element(demo.getByText('party is text, seats is text')).toBeVisible();
    await expect
      .element(
        demo.getByText(
          'No chart type fits these columns yet. Charts need at least one column of numbers.',
        ),
      )
      .toBeVisible();
    await expect.element(chart(demo)).not.toBeInTheDocument();
    await userEvent.fill(box, DATA_EDITED_CSV.replace('Conservatives,86', 'Conservatives,80'));
    await expect.poll(() => chartText(demo)).toContain('Seats by party Fictional parliament');
    await expect.poll(() => chartText(demo)).toContain('Demo data only');
    expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual([
      'Seats by party',
      'Fictional parliament',
      'Demo data only',
    ]);
    for (const name of ['Subtitle', 'Source'])
      await userEvent.fill(demo.getByRole('textbox', { name, exact: true }), '');
    await expect.poll(() => chartText(demo)).not.toContain('Fictional parliament');
    await expect.poll(() => chartText(demo)).not.toContain('Demo data only');
    expect(error).not.toHaveBeenCalled();
  });

  test('picking another suggestion draws that chart type, and a new paste brings its own suggestions', async () => {
    const demo = await playedDemo();
    const suggestions = demo.getByRole('list', { name: 'Suggested for your data' });

    await userEvent.click(suggestions.getByRole('button', { name: 'Bar' }));
    await expect.element(chart(demo)).toHaveAccessibleName(/^Bar chart showing /);
    expect(seen(demo).suggestions.map((entry) => entry.picked)).toEqual([true, false, false]);

    const box = demo.getByRole('textbox', { name: 'Paste a table' });
    await userEvent.fill(box, 'month,visitors\n2024-01-01,120\n2024-02-01,180\n2024-03-01,150');
    await expect.element(demo.getByText('month is a date, visitors is a number')).toBeVisible();
    expect(seen(demo).suggestions).toEqual([
      { name: 'Line', reason: 'Follows visitors over month', picked: false },
      { name: 'Area', reason: 'Fills the area under visitors over month', picked: false },
      { name: 'Column', reason: 'Compares visitors by month in upright columns', picked: false },
    ]);
    await expect.element(demo.getByText('Pick a suggestion to draw it.')).toBeVisible();

    await userEvent.click(suggestions.getByRole('button', { name: 'Line' }));
    await expect.element(chart(demo)).toHaveAccessibleName(/^Line chart showing /);
    expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual(['', '', '']);
  });

  test.each([
    { kind: 'empty', text: '' },
    { kind: 'refused', text: 'party,seats\nGreens,41,extra' },
  ])('an unrelated table replaces the old pick and chart text after the box is $kind', async ({
    kind,
    text,
  }) => {
    const demo = await playedDemo();
    expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual([
      DATA_TITLE,
      DATA_SUBTITLE,
      DATA_SOURCE,
    ]);
    // Column fits both tables, so a stale pick would stay pressed after the paste.
    await userEvent.click(demo.getByRole('button', { name: 'Column', exact: true }));
    await expect.poll(() => categoryDirection(demo)).toBe('horizontal');
    const box = demo.getByRole('textbox', { name: 'Paste a table', exact: true });
    await userEvent.fill(box, text);
    await expect
      .element(
        demo.getByText(
          kind === 'empty'
            ? 'Paste a table to see how each column reads.'
            : 'Row 2 has 3 values and the header has 2 columns.',
        ),
      )
      .toBeVisible();
    await userEvent.fill(box, 'month,visitors\n2024-01-01,120\n2024-02-01,180\n2024-03-01,150');
    await expect.element(demo.getByText('month is a date, visitors is a number')).toBeVisible();
    expect(seen(demo).suggestions).toEqual([
      { name: 'Line', reason: 'Follows visitors over month', picked: false },
      { name: 'Area', reason: 'Fills the area under visitors over month', picked: false },
      { name: 'Column', reason: 'Compares visitors by month in upright columns', picked: false },
    ]);
    await userEvent.click(demo.getByRole('button', { name: 'Line', exact: true }));
    await expect
      .element(chart(demo))
      .toHaveAccessibleName('Line chart showing What does your data show? (3 data points)');
    expect([seen(demo).title, seen(demo).subtitle, seen(demo).source]).toEqual(['', '', '']);
  });

  test('a paste no chart fits says so and does not ask for a pick', async () => {
    const demo = await playedDemo();
    const box = demo.getByRole('textbox', { name: 'Paste a table' });
    await userEvent.fill(box, 'month,visitors\n2024-01-01,120\n2024-02-01,180');
    const pickNote = demo.getByText('Pick a suggestion to draw it.');
    await expect.element(pickNote).toBeVisible();

    await userEvent.fill(box, 'party,leader\nGreens,Ana\nLiberals,Ben');
    await expect.element(demo.getByText('party is text, leader is text')).toBeVisible();
    await expect
      .element(
        demo.getByText(
          'No chart type fits these columns yet. Charts need at least one column of numbers.',
        ),
      )
      .toBeVisible();
    expect(seen(demo).suggestions).toEqual([]);
    await expect.element(pickNote).not.toBeInTheDocument();
  });

  test('the arrow keys, Home and End move between the tabs and take focus with them', async () => {
    const demo = await playedDemo();
    const tab = (name: string) => demo.getByRole('tab', { name });
    const panel = (name: string) => demo.getByRole('tabpanel', { name });
    await userEvent.click(tab('Paste a table'));

    const steps: [string, string][] = [
      ['{ArrowRight}', 'Search public data'],
      ['{ArrowRight}', 'Paste a table'],
      ['{ArrowLeft}', 'Search public data'],
      ['{Home}', 'Paste a table'],
      ['{End}', 'Search public data'],
    ];
    for (const [key, name] of steps) {
      await userEvent.keyboard(key);
      await expect.element(tab(name)).toHaveAttribute('aria-selected', 'true');
      await expect.element(tab(name)).toHaveFocus();
      await expect.element(panel(name)).toBeVisible();
    }
  });

  test("a paste the reader can't read shows the reader's own refusal and no suggestions", async () => {
    const demo = await playedDemo();
    await userEvent.fill(
      demo.getByRole('textbox', { name: 'Paste a table' }),
      'party,seats\nGreens,41,extra',
    );
    await expect
      .element(demo.getByText('Row 2 has 3 values and the header has 2 columns.'))
      .toBeVisible();
    expect(seen(demo).suggestions).toEqual([]);
    await expect.element(chart(demo)).not.toBeInTheDocument();
  });

  test("the search tab links each query into the editor's find screen", async () => {
    const demo = await playedDemo();
    await userEvent.click(demo.getByRole('tab', { name: 'Search public data' }));
    const search = demo.getByRole('form', { name: 'Search public data' });
    const field = search.getByRole('textbox', { name: 'Search public data' });
    // The editor's find screen takes up to 500 characters.
    await expect.element(field).toHaveAttribute('maxlength', '500');
    await userEvent.fill(field, 'Rent by state');

    await expect
      .element(search.getByRole('link', { name: 'Search in the editor' }))
      .toHaveAttribute('href', '/app/#/new/find?q=Rent%20by%20state');
    const examples = demo
      .getByRole('tabpanel', { name: 'Search public data' })
      .getByRole('listitem')
      .elements()
      .map((item) => [item.textContent, item.querySelector('a')?.getAttribute('href')]);
    expect(examples).toEqual([
      ['Unemployment rate since 2000', '/app/#/new/find?q=Unemployment%20rate%20since%202000'],
      [
        'Median household income by state',
        '/app/#/new/find?q=Median%20household%20income%20by%20state',
      ],
      [
        'US electricity generation by source',
        '/app/#/new/find?q=US%20electricity%20generation%20by%20source',
      ],
    ]);
  });
});

/** A stacked island waiting off screen, with room to scroll its stage into view. */
async function dockedDemo(width = 375, height = 812, coarse = true) {
  await page.viewport(width, height);
  onTestFinished(async () => {
    await page.viewport(1280, 900);
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  browserMatches('(pointer: coarse)', coarse);
  holdClock();
  await render(
    <>
      <div style={{ height: 900 }} />
      <section aria-label="Docked data" style={{ paddingInline: 20 }}>
        <DataDemo timing={{ ...FAST_TIMING, perCharacterMs: 40 }} />
      </section>
      <div style={{ height: 900 }} />
    </>,
  );
  const demo = region('Docked data');
  const controls = width < 1024 ? demo.getByRole('group', { name: 'Demo controls' }) : demo;
  await expect.element(controls.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
  await expect.poll(() => seen(demo).text).toBe(width < 1024 ? DATA_SAMPLE_CSV : '');
  return demo;
}

/**
 * Returns the bar's stage with the one sanctioned structural read: the bar is
 * last in the stage's block, which has no role of its own before a chart draws.
 * @throws {Error} The bar has no parent block.
 */
function stageOf(bar: Locator): HTMLElement {
  const stage = bar.element().parentElement;
  if (!stage) throw new Error('Demo controls has no stage block.');
  return stage;
}

/** Scrolls the drawn chart into view, using its stage before it draws, without reader input. */
function viewStage(demo: Locator): void {
  const bar = demo.getByRole('group', { name: 'Demo controls' });
  window.scrollBy({ top: stageOf(bar).getBoundingClientRect().top - 80, behavior: 'instant' });
}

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

/** A field's initial caption and each prefix of the script's typed text. */
function fieldCaptions(label: string, text: string): string[] {
  return [
    `${label}`,
    ...Array.from(text, (_, index) => `${label} ${text.slice(0, index + 1)}`).filter(
      (value) => !value.endsWith(' '),
    ),
  ];
}

/** The rendered suggestions list's height, including its reserved room. */
function suggestionsHeight(demo: Locator): number {
  return demo
    .getByRole('list', { name: 'Suggested for your data', includeHidden: true })
    .element()
    .getBoundingClientRect().height;
}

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
      expect(reservedHeight).toBe(DATA_PHONE_HEIGHT);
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

  test.each([
    375, 1280,
  ])('suggestions stay visible for the filled phone and enter with the empty desktop sample at %ipx', async (width) => {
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
  });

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
    const recorder = recordBarCaptions(bar);
    onTestFinished(recorder.stop);
    const stage = stageOf(demo.getByRole('group', { name: 'Demo controls' }));
    const offset = () =>
      stage.getBoundingClientRect().top - demo.element().getBoundingClientRect().top;
    const offsets = [offset()];
    const observer = new MutationObserver(() => offsets.push(offset()));
    observer.observe(bar.element(), { subtree: true, childList: true, characterData: true });
    onTestFinished(() => observer.disconnect());
    viewStage(demo);
    await playUntil(bar.getByRole('button', { name: 'Replay demo' }), { stepMs: 20 });
    expect(recorder.captions()).toEqual([
      '',
      'Use the sample table',
      'Bar',
      ...DATA_EDITS.flatMap(({ party, seats }) => fieldCaptions(party, seats)),
      'Column',
      DATA_PICK.name,
      ...fieldCaptions('Title', DATA_TITLE),
      ...fieldCaptions('Subtitle', DATA_SUBTITLE),
      ...fieldCaptions('Source', DATA_SOURCE),
      '',
    ]);
    expect([...new Set(offsets)]).toEqual([offsets[0]]);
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
    expect(seen(demo)).toEqual({
      tab: 'Paste a table',
      text: DATA_SAMPLE_CSV,
      columns: 'party is text, seats is a number',
      suggestions: SAMPLE_SUGGESTIONS.map((entry) => ({ ...entry, picked: entry.name === 'Bar' })),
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

  test.each([
    false,
    true,
  ])('keeps a full press target joined to the short chart or stuck at the viewport bottom without sideways scroll (coarse: %s)', async (coarse) => {
    const input = cdp();
    await input.send('Emulation.setTouchEmulationEnabled', { enabled: coarse, maxTouchPoints: 2 });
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
  });

  test.each([
    { kind: 'empty', text: '', message: 'Paste a table to see how each column reads.' },
    {
      kind: 'refused',
      text: 'party,seats\nGreens,41,extra',
      message: 'Row 2 has 3 values and the header has 2 columns.',
    },
  ])('releases the reserved space and chart after the reader takes over with an $kind paste', async ({
    text,
    message,
  }) => {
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
  });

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

let contractEditCell = 0;
function contractServer() {
  const server = showServerRender('Data contract server');
  try {
    return seen(server);
  } finally {
    server.element().remove();
  }
}

const CONTRACT_LABEL = 'Data contract';
describeDemo(demoEntry('landing/data'), {
  script: DATA_SCRIPT,
  server: contractServer,
  edited: () => ({
    ...contractServer(),
    title: 'Reader',
    chart:
      'Pie chart showing Reader with 6 series (Social Democrats, Conservatives, Greens, Liberals, Left Alliance, Independents) (6 data points)',
  }),
  act: async (step, root) => {
    if (step.kind !== 'type' || step.target.name !== 'Paste a table') return false;
    const box = root.getByRole('textbox', { name: 'Paste a table', exact: true });
    const element = box.element();
    if (!(element instanceof HTMLTextAreaElement)) throw new Error('Expected the paste box');
    const cell = DATA_EDITS[contractEditCell++];
    if (!cell) throw new Error('Unexpected CSV edit');
    await box.fill(
      element.value
        .split('\n')
        .map((row) => (row.startsWith(`${cell.party},`) ? `${cell.party},${step.text}` : row))
        .join('\n'),
    );
    return true;
  },
  render: async () => {
    contractEditCell = 0;
    const rendered = await render(
      <section aria-label={CONTRACT_LABEL} style={{ paddingInline: 20 }}>
        <DataDemo timing={FAST_TIMING} />
      </section>,
    );
    const root = region(CONTRACT_LABEL);
    // Reduced motion keeps the authored project; normal playback starts with an empty chart.
    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches)
      await expect.element(chart(root)).toBeVisible();
    return {
      root,
      read: () => seen(root),
      reset: async () => {
        const box = root.getByRole('textbox', { name: 'Paste a table', exact: true });
        await box.fill('other,value\na,1\nb,2');
        await box.fill('');
      },
      edit: async () => {
        await root
          .getByRole('textbox', { name: 'Paste a table', exact: true })
          .fill(DATA_EDITED_CSV);
        await root.getByRole('button', { name: 'Donut', exact: true }).click();
        for (const [name, text] of [
          ['Title', 'Reader'],
          ['Subtitle', DATA_SUBTITLE],
          ['Source', DATA_SOURCE],
        ]) {
          await root.getByRole('textbox', { name, exact: true }).fill(text);
        }
      },
      unmount: rendered.unmount,
    };
  },
});

test('data demo reports the reader takeover with its registered analytics id', async () => {
  const sdk = fakeSdk();
  await initAnalytics({ key: 'phc_demo_test', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  sdk.calls.length = 0;
  holdClock();
  await render(
    <section aria-label="Data analytics">
      <DataDemo timing={FAST_TIMING} />
    </section>,
  );
  const root = region('Data analytics');
  await expect.element(root.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  await root.getByRole('textbox', { name: 'Paste a table', exact: true }).click();
  await expect.element(root.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  expect(sdk.calls.filter((call) => call[1] === 'demo_interacted')).toEqual([
    [
      'capture',
      'demo_interacted',
      { demo: 'landing/data', action: 'play', page: location.pathname },
    ],
    [
      'capture',
      'demo_interacted',
      { demo: 'landing/data', action: 'takeover', page: location.pathname },
    ],
  ]);
});
