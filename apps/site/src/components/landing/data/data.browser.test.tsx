/**
 * The data demo in Chromium: core's real import reader, column profile,
 * suggestions and `chartType.choose`, the real chart drawn through
 * `mountVisualization`, and the real pointer player running the section's
 * script. Timeouts are held (the player's clock) and the test moves them on,
 * so the script's waits cost no real time.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { DATA_SAMPLE_CSV, DATA_SCRIPT } from '../../../landing/data';
import { readPastedTable } from '../../../lib/studio-data';
import { staticSvg } from '../../../lib/studio-demo';
import { type DemoTiming, resolveTarget } from '../../shared/demo-pointer';
import { DataDemo } from './DataDemo';
import { endData, pickedChart, readPaste } from './data-state';

const QUICK: Partial<DemoTiming> = { moveMs: 30, pressMs: 10, perCharacterMs: 5 };
const TARGETS = DATA_SCRIPT.flatMap((step) => ('target' in step ? [step.target] : []));
/** The title core's new table starts with, which the chart keeps until the reader writes one. */
const NEW_TITLE = 'What does your data show?';
const SAMPLE_SUGGESTIONS = [
  { name: 'Bar', reason: 'Compares seats by party, with room for long names' },
  { name: 'Column', reason: 'Compares seats by party in upright columns' },
  { name: 'Donut', reason: 'Shows each party’s share of all seats' },
];

function region(label: string): Locator {
  return page.getByRole('region', { name: label });
}

/** The chart on the paper: the live one once drawn, the build-time one before. */
function chart(demo: Locator): Locator {
  return demo.getByRole('img', { name: /^\w[\w ]* chart showing / });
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
    chart:
      demo
        .getByRole('img', { name: /^\w[\w ]* chart showing /, includeHidden: true })
        .query()
        ?.getAttribute('aria-label') ?? null,
  };
}

function holdClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/** Moves the held clock on in steps until `locator` is on the page. */
async function playUntil(locator: Locator) {
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(500);
      return locator.query() !== null;
    })
    .toBe(true);
}

/** Renders a live demo and waits until its script has played to the end and the chart has drawn. */
async function playedDemo(label = 'Data demo') {
  holdClock();
  await render(
    <section aria-label={label}>
      <DataDemo timing={QUICK} />
    </section>,
  );
  const demo = region(label);
  await playUntil(demo.getByRole('button', { name: 'Replay demo' }));
  await expect.element(chart(demo)).toBeVisible();
  return demo;
}

/** The island's server markup with the build-time chart in its slot, as Data.astro renders it, unhydrated. */
function showServerRender(label: string): Locator {
  const end = endData();
  const picked = pickedChart(readPaste(end.text), end.picked);
  if (!picked?.ok) throw new Error('The sample makes no chart.');
  const slot = 'BUILD_TIME_SVG';
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label={label}>
      <DataDemo>{slot}</DataDemo>
    </section>,
  ).replace(slot, staticSvg(picked.project, { width: 720, height: 320, idPrefix: 'data' }));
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
  test("after a full play the sample's column types and core's three suggestions show, and Bar is drawn", async () => {
    const error = vi.spyOn(console, 'error');
    const demo = await playedDemo();

    const core = readPastedTable(DATA_SAMPLE_CSV);
    if (!core.ok) throw new Error(core.message);
    expect(core.suggestions.map((entry) => entry.name)).toEqual(['Bar', 'Column', 'Donut']);
    expect(core.columns).toEqual([
      { field: 'party', type: 'text' },
      { field: 'seats', type: 'number' },
    ]);
    expect(seen(demo)).toEqual({
      tab: 'Paste a table',
      text: DATA_SAMPLE_CSV,
      columns: 'party is text, seats is a number',
      suggestions: SAMPLE_SUGGESTIONS.map((entry) => ({ ...entry, picked: entry.name === 'Bar' })),
      chart: `Bar chart showing ${NEW_TITLE} (6 data points)`,
    });
    expect(error).not.toHaveBeenCalled();
  });

  test('the end state equals the server render, and every script target resolves to the control a reader finds', async () => {
    const demo = await playedDemo('Live data');
    const server = showServerRender('Server data');
    expect(seen(demo)).toEqual(seen(server));

    const root = demo.element();
    for (const target of TARGETS) {
      const byRole = demo.getByRole(target.role as 'button', { name: target.name, exact: true });
      expect(resolveTarget(root, target)).toBe(byRole.element());
    }
  });

  test('picking another suggestion draws that chart type, and a new paste brings its own suggestions', async () => {
    const demo = await playedDemo();
    const suggestions = demo.getByRole('list', { name: 'Suggested for your data' });

    await userEvent.click(suggestions.getByRole('button', { name: 'Donut' }));
    await expect.element(chart(demo)).toHaveAccessibleName(/^Pie chart showing /);
    expect(seen(demo).suggestions.map((entry) => entry.picked)).toEqual([false, false, true]);

    const box = demo.getByRole('textbox', { name: 'Paste a table' });
    await userEvent.fill(box, 'month,visitors\n2024-01-01,120\n2024-02-01,180\n2024-03-01,150');
    await expect.element(demo.getByText('month is a date, visitors is a number')).toBeVisible();
    expect(seen(demo).suggestions).toEqual([
      { name: 'Line', reason: 'Follows visitors over month', picked: false },
      { name: 'Area', reason: 'Fills in visitors over month, to show its size', picked: false },
      { name: 'Column', reason: 'Compares visitors by row in upright columns', picked: false },
    ]);
    await expect.element(demo.getByText('Pick a suggestion to draw it.')).toBeVisible();

    await userEvent.click(suggestions.getByRole('button', { name: 'Line' }));
    await expect.element(chart(demo)).toHaveAccessibleName(/^Line chart showing /);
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
    await userEvent.fill(
      search.getByRole('textbox', { name: 'Search public data' }),
      'Rent by state',
    );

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
