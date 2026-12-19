import { embedDocument } from '@openstudio/core/embed-document';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
/** Reader behavior of the embed runtime for charts and tables: first draw, malformed documents, fallback height and failures after drawing. */
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import '@opendata-ai/openchart-vanilla/styles.css';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { boot, heights, inline } from './runtime.test-support';

test('draws the authored chart, replaces the fallback, resizes and shows only the authored tooltip', async () => {
  const authored = structuredClone(revenueSpec);
  authored.data = revenueSpec.data.filter((row) => row.company === 'Amazon');
  authored.encoding.tooltip = [
    { field: 'year', type: 'temporal' },
    { field: 'revenue', type: 'quantitative', title: 'Revenue ($bn)' },
  ];
  const { host, fallback } = inline(authored);
  const messages = heights();
  const starting = boot();
  expect(fallback.isConnected).toBe(true);
  expect(host.getBoundingClientRect().height).toBe(397);
  await starting;
  expect(fallback.isConnected).toBe(false);
  const plot = page.getByLabelText('Amazon: line with 6 data points', { exact: true });
  await expect.element(plot).toBeVisible();
  await expect
    .poll(() => messages)
    .toEqual([
      { type: 'openstudio:height', height: 397 },
      { type: 'openstudio:height', height: Math.ceil(host.getBoundingClientRect().height) },
    ]);
  const bounds = plot.element().getBoundingClientRect();
  const area = host.getBoundingClientRect();
  await page
    .elementLocator(host)
    .hover({ position: { x: bounds.right - 1 - area.left, y: bounds.top + 1 - area.top } });
  await expect.element(page.getByRole('tooltip')).toMatchTextContent(/^2024Revenue \(\$bn\)638$/);
  const before = host.getBoundingClientRect().height;
  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  host.style.width = '320px';
  await expect.poll(() => host.querySelector('svg')?.getBoundingClientRect().width).toBe(320);
  await expect.poll(() => host.getBoundingClientRect().height).not.toBe(before);
  await expect
    .poll(() => messages.at(-1))
    .toEqual({
      type: 'openstudio:height',
      height: Math.ceil(host.getBoundingClientRect().height),
    });
});

test('draws the complete first table page from the inline document', async () => {
  const { host, fallback } = inline(
    tableSpec(
      [
        { company: 'Alpha', rate: 2 },
        { company: 'Beta', rate: 4 },
        { company: 'Gamma', rate: 6 },
      ],
      {
        columns: [
          { key: 'company', label: 'Company' },
          { key: 'rate', label: 'Rate' },
        ],
        pagination: { pageSize: 2 },
      },
    ),
  );
  const messages = heights();
  await boot();
  expect(fallback.isConnected).toBe(false);
  expect(
    page
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['CompanyRate', 'Alpha2', 'Beta4']);
  await expect
    .poll(() => messages.at(-1))
    .toEqual({ type: 'openstudio:height', height: Math.ceil(host.getBoundingClientRect().height) });
});

test.each(['{', '{"format":"other"}'])(
  'keeps the fallback and logs once for broken inline JSON: %s',
  async (json) => {
    const { host, script, fallback } = inline();
    script.textContent = json;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    const messages = heights();
    await boot();
    expect([...host.childNodes]).toEqual([fallback]);
    expect(log.mock.calls).toEqual([['OpenStudio embed:', expect.any(Error)]]);
    await expect.poll(() => messages).toEqual([{ type: 'openstudio:height', height: 397 }]);
  },
);

test('posts the fallback height again after its image loads even when the document is broken', async () => {
  const { host, script, fallback } = inline();
  script.textContent = '{';
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const messages = heights();
  await boot();
  await expect.poll(() => messages).toEqual([{ type: 'openstudio:height', height: 397 }]);
  const image = URL.createObjectURL(
    new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="640" height="430"></svg>'], {
      type: 'image/svg+xml',
    }),
  );
  onTestFinished(() => URL.revokeObjectURL(image));
  fallback.removeAttribute('width');
  fallback.removeAttribute('height');
  fallback.src = image;
  await expect.poll(() => fallback.naturalHeight).toBe(430);
  await expect.poll(() => messages.at(-1)).toEqual({ type: 'openstudio:height', height: 430 });
  expect([...host.childNodes]).toEqual([fallback]);
  expect(log.mock.calls).toEqual([['OpenStudio embed:', expect.any(Error)]]);
});

test('a failure after the first draw destroys the mount and deliberately keeps the fallback', async () => {
  // Deliver the preference change synchronously. Only the redraw should see the
  // failure, never OpenChart's independent per-frame appearance checks.
  const match = window.matchMedia.bind(window);
  const dark = '(prefers-color-scheme: dark)';
  const preference = match(dark);
  const media = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((query) => (query === dark ? preference : match(query)));
  onTestFinished(() => {
    media.mockRestore();
  });
  const { host, fallback } = inline(revenueSpec, 'auto');
  const messages = heights();
  await boot();
  expect(fallback.isConnected).toBe(false);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  media.mockImplementation(() => {
    throw new Error('System preference is unavailable.');
  });
  onTestFinished(() => {
    log.mockRestore();
  });
  preference.dispatchEvent(new Event('change'));
  media.mockRestore();
  await expect.poll(() => [...host.childNodes]).toEqual([fallback]);
  await expect.poll(() => messages.at(-1)).toEqual({ type: 'openstudio:height', height: 397 });
  expect(log.mock.calls).toEqual([
    ['OpenStudio embed:', new Error('System preference is unavailable.')],
  ]);
  preference.dispatchEvent(new Event('change'));
  expect([...host.childNodes]).toEqual([fallback]);
});

test('the shipped sequence uses the saved timing and returns to the full chart', async () => {
  const sequence = springSequence();
  sequence.start = 'manual';
  sequence.steps[2].atMs = 7500;
  const chart = embedDocument({ ...monthlyRates(), sequence }, { runtime: 'test', width: 640 });
  const { script } = inline(chart.spec);
  script.textContent = JSON.stringify(chart);
  await boot();
  const next = page.getByRole('button', { name: 'Next step' });
  await expect.element(next).toBeVisible();
  for (const name of ['Intro', 'Mark spring', 'Only North', 'Zoom to spring']) {
    await next.click();
    await expect.element(page.getByRole('status')).toHaveTextContent(name);
  }
  await expect.element(page.getByText('April low', { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText(
        'North · 2024-03-01 to 2024-06-01 · Y axis 41.2 to 58.8 · Spring · April low',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(page.getByRole('slider', { name: 'Sequence time' })).toHaveValue('8500');
  await page.getByRole('button', { name: 'Show full chart' }).click();
  await expect
    .element(page.getByLabelText('South: line with 12 data points', { exact: true }))
    .toBeVisible();
  await expect.element(page.getByText('April low', { exact: true })).not.toBeInTheDocument();
});

test('controls switch to instant navigation at a motion-off compact breakpoint', async () => {
  const base = monthlyRates();
  const spec = { ...base.spec, animation: true, overrides: { compact: { animation: false } } };
  const chart = embedDocument(
    { ...base, spec, sequence: { ...springSequence(), start: 'manual' } },
    { runtime: 'test', width: 640 },
  );
  const { host, script } = inline(chart.spec);
  host.style.width = '640px';
  script.textContent = JSON.stringify(chart);
  await boot();
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect.element(play).toBeVisible();
  host.style.width = '320px';
  await expect.element(play).not.toBeInTheDocument();
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Intro');
  host.style.width = '640px';
  await expect.element(play).toBeVisible();
});

test('a paused zoom lets the reader inspect either settled endpoint', async () => {
  const chart = embedDocument(
    { ...monthlyRates(), sequence: { ...springSequence(), start: 'manual' } },
    { runtime: 'test', width: 640 },
  );
  const { script } = inline(chart.spec);
  script.textContent = JSON.stringify(chart);
  await boot();
  const next = page.getByRole('button', { name: 'Next step' });
  for (const name of ['Intro', 'Mark spring', 'Only North', 'Zoom to spring']) {
    await next.click();
    await expect.element(page.getByRole('status')).toHaveTextContent(name);
  }
  const slider = page.getByRole('slider', { name: 'Sequence time' });
  for (const side of ['before', 'after']) {
    await expect.element(slider).toHaveValue('8000');
    (slider.element() as HTMLInputElement).focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect.element(slider).toHaveValue('7999');
    await page.getByRole('button', { name: `Inspect ${side}` }).click();
    if (side === 'before') {
      await expect.element(slider).toHaveValue('5800');
      await expect.element(page.getByRole('status')).toHaveTextContent('Only North');
      await next.click();
    }
  }
  await expect.element(slider).toHaveValue('8000');
  await expect.element(page.getByText('April low', { exact: true })).toBeVisible();
});

test('Searching the embed counts matches and sums Trips across pages, including an empty search result', async () => {
  inline(
    tableSpec(
      [
        { Route: 7, Neighborhood: 'River Grove', Trips: 1200 },
        { Route: 19, Neighborhood: 'Downtown', Trips: 800 },
        { Route: 21, Neighborhood: 'Westwood', Trips: 120 },
        { Route: 36, Neighborhood: 'Meadow Park', Trips: 700 },
        { Route: 44, Neighborhood: 'South Village', Trips: 1334 },
        { Route: 62, Neighborhood: 'North Hills', Trips: 754 },
        { Route: 71, Neighborhood: 'Oak Forest', Trips: 899 },
        { Route: 83, Neighborhood: 'Highland Heights', Trips: 500 },
      ],
      {
        columns: [
          { key: 'Route', total: false },
          { key: 'Neighborhood', total: false },
          { key: 'Trips', total: true },
        ],
        search: true,
        pagination: { pageSize: 5 },
        totalRow: true,
      },
    ),
  );
  await boot();
  const search = page.getByRole('searchbox', { name: 'Search table' });
  const cells = () =>
    page
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent);
  const firstPage = [
    '7',
    'River Grove',
    '1,200',
    '19',
    'Downtown',
    '800',
    '21',
    'Westwood',
    '120',
    '36',
    'Meadow Park',
    '700',
    '44',
    'South Village',
    '1,334',
    'Total',
    '',
    '6,307',
  ];
  await expect.poll(cells).toEqual(firstPage);
  // Seven neighborhoods contain "o", so two of the matches are on the second page.
  await search.fill('o');
  const count = page.getByText('7 matching rows', { exact: true });
  await expect.element(count).toBeVisible();
  await expect
    .element(page.getByRole('status'))
    .toMatchTextContent(/^Search found 7 matching rows\.$/);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect
    .poll(cells)
    .toEqual(['62', 'North Hills', '754', '71', 'Oak Forest', '899', 'Total', '', '5,807']);
  await expect.element(count).toBeVisible();
  await search.fill('Downtown');
  await expect.element(page.getByText('1 matching row', { exact: true })).toBeVisible();
  await expect.poll(cells).toEqual(['19', 'Downtown', '800', 'Total', '', '800']);
  await search.fill('Uptown');
  const empty = page.getByText('0 matching rows', { exact: true });
  await expect.element(empty).toBeVisible();
  await expect.element(page.getByText('No results found', { exact: true })).toBeVisible();
  await expect.poll(cells).toEqual([]);
  await search.clear();
  await expect.poll(cells).toEqual(firstPage);
  await expect.element(empty).not.toBeInTheDocument();
});

test('a bar embed listens for no mark clicks, which only the editor asks for', async () => {
  inline({
    mark: 'bar',
    data: dataTable([
      { Branch: 'Lake', Visits: 3200 },
      { Branch: 'Central', Visits: 8700 },
    ]).rows,
    encoding: {
      x: { field: 'Visits', type: 'quantitative' },
      y: { field: 'Branch', type: 'nominal' },
    },
  });
  // A listener leaves nothing visible in the drawing, so the spy records each registration and
  // calls through to the browser's own method.
  const added = vi.spyOn(EventTarget.prototype, 'addEventListener');
  onTestFinished(() => added.mockRestore());
  await boot();
  const marks = ['Lake: 3.2k', 'Central: 8.7k'].map((label) =>
    page.getByLabelText(label, { exact: true }).element(),
  );
  expect(
    marks.map((mark) =>
      added.mock.contexts.some(
        (target, index) => target === mark && added.mock.calls[index]?.[0] === 'click',
      ),
    ),
  ).toEqual([false, false]);
});
