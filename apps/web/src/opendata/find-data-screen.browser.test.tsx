/** The public-data search route through the real application. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { paste } from '../test/clipboard';
import {
  CONSUMER_PRICE_INDEX,
  discoverResponse,
  FAIR_MARKET_RENTS,
  searchedQuery,
  stubOpenData,
} from '../test/opendata';
import { holdChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

const path = '/v1/discover/batch';

test('a route query searches on load and selects the first result with its full limitations', async () => {
  const { requests } = stubOpenData({
    [path]: () => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('rent');
  const list = studio.getByRole('listbox', { name: 'Search results' });
  const option = list.getByRole('option', { name: /HUD Fair Market Rents/ });
  await expect.element(option).toHaveAttribute('aria-selected', 'true');
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  await expect
    .element(detail.getByText('Estimates for small counties are based on the nearest metro area.'))
    .toBeVisible();
  await expect.element(detail.getByText('Rents are set once a year.')).toBeVisible();
  const link = detail.getByRole('link', { name: 'View on OpenData' });
  await expect.element(link).toHaveAttribute('target', '_blank');
  await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(requests).toEqual([
    {
      method: 'POST',
      path,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: { queries: ['rent'], limit_per_query: 10 },
    },
  ]);
});

test('an empty route sends no request and example searches update the hash', async () => {
  const { requests } = stubOpenData({ [path]: () => discoverResponse([CONSUMER_PRICE_INDEX]) });
  const studio = await renderStudio({ hash: '#/new/find' });
  await expect.element(studio.getByRole('textbox', { name: 'Search public data' })).toHaveValue('');
  expect(requests).toEqual([]);
  await studio.getByRole('button', { name: 'Unemployment rate since 2000' }).click();
  await expect.poll(() => location.hash).toBe('#/new/find?q=Unemployment%20rate%20since%202000');
  await expect
    .element(studio.getByRole('option', { name: /BLS Consumer Price Index/ }))
    .toBeVisible();
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['Unemployment rate since 2000'], limit_per_query: 10 },
  ]);
});

const fullRents = {
  ...FAIR_MARKET_RENTS,
  temporal_granularity: 'Yearly',
  geographic_scope: 'States',
  columns: [
    { name: 'state', type: 'string', sample_values: ['Alabama', 'Alaska', 'Arizona', 'Iowa'] },
    { name: 'year', type: 'Date', sample_values: [2020, 2021] },
    { name: 'rent', type: 'integer', sample_values: [1200] },
    { name: 'unit', type: 'VARCHAR', sample_values: ['USD'] },
    { name: 'extra', type: 'Text', sample_values: [{ a: 1 }] },
  ],
};
const sparseItems = Array.from({ length: 9 }, (_, index) => ({
  provider: 'fred',
  slug: `item-${index}`,
  name: `Item ${index}`,
}));
/** Searches "rent" with eleven results: one with every field, one sparse, nine named only. */
async function elevenResults() {
  const sparse = { provider: 'fred', slug: 'sparse', name: 'Sparse data' };
  const { requests } = stubOpenData({
    [path]: () => discoverResponse([fullRents, sparse, ...sparseItems]),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const list = studio.getByRole('listbox', { name: 'Search results' });
  await expect
    .element(list.getByRole('option', { name: /HUD Fair Market Rents/ }))
    .toHaveAttribute('aria-selected', 'true');
  return { studio, list, requests, detail: studio.getByRole('region', { name: 'Dataset detail' }) };
}

test('results list ten datasets with full and sparse summaries from one request', async () => {
  const { list, requests } = await elevenResults();
  expect(
    list
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual([
    'HUD Fair Market Rents2005–2025U.S. Department of Housing and Urban Development · 203,795 rows, too large to chart directly · Yearly · StatesThe rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.stateyearrentunit+1 more',
    'Sparse dataNo periodFRED',
    ...sparseItems.slice(0, 8).map((item) => `${item.name}No periodFRED`),
  ]);
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['rent'], limit_per_query: 10 },
  ]);
});

test('a dataset with every field shows each one in the detail', async () => {
  const { detail } = await elevenResults();
  await expect
    .element(detail)
    .toHaveTextContent(
      'HUD Fair Market RentsU.S. Department of Housing and Urban DevelopmentView on OpenDataRows203,795Period2005–2025EveryYearlyGeographyStatesUpdatedOct 1, 2025The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.LimitationsEstimates for small counties are based on the nearest metro area.Rents are set once a year.ColumnsNameTypeSample valuesstateTextAlabama, Alaska, ArizonayearDate2020, 2021rentNumber1200unitTextUSDextraText{"a":1}Use this datasetOpens a new chart with the assistant. Nothing is sent to a model until you send it.',
    );
});

test('Arrow Down selects the next result and its sparse detail leaves out empty sections', async () => {
  const { studio, list, detail } = await elevenResults();
  await list.getByRole('option', { name: /HUD Fair Market Rents/ }).click();
  await studio.userEvent.keyboard('{ArrowDown}');
  await expect
    .element(list.getByRole('option', { name: /Sparse data/ }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(detail)
    .toHaveTextContent(
      'Sparse dataFREDView on OpenDataUse this datasetOpens a new chart with the assistant. Nothing is sent to a model until you send it.',
    );
  await expect
    .element(detail.getByRole('heading', { name: 'Limitations' }))
    .not.toBeInTheDocument();
  await expect.element(detail.getByRole('heading', { name: 'Columns' })).not.toBeInTheDocument();
});

test('End and Home select the last and first listed result', async () => {
  const { studio, list } = await elevenResults();
  await list.getByRole('option', { name: /HUD Fair Market Rents/ }).click();
  await studio.userEvent.keyboard('{End}');
  await expect
    .element(list.getByRole('option', { name: /Item 7/ }))
    .toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('{Home}');
  await expect
    .element(list.getByRole('option', { name: /HUD Fair Market Rents/ }))
    .toHaveAttribute('aria-selected', 'true');
});

test('search history restores each query and Back reaches New chart', async () => {
  const { requests } = stubOpenData({
    [path]: (request) =>
      discoverResponse(
        searchedQuery(request) === 'income' ? [FAIR_MARKET_RENTS] : [CONSUMER_PRICE_INDEX],
      ),
  });
  const studio = await renderStudio({ hash: '#/new' });
  const expectResults = async (dataset: typeof CONSUMER_PRICE_INDEX, row: string) => {
    const list = studio.getByRole('listbox', { name: 'Search results' });
    await expect
      .element(list.getByRole('option', { name: dataset.name, exact: true }))
      .toBeVisible();
    expect(
      list
        .getByRole('option')
        .elements()
        .map((option) => option.textContent),
    ).toEqual([row]);
  };
  const cpi =
    'BLS Consumer Price IndexNo periodBureau of Labor Statistics · 3,000 rowsHow much more or less things cost each month than they did in 1982 to 1984.';
  const rents =
    'HUD Fair Market Rents2005–2025U.S. Department of Housing and Urban Development · 203,795 rows, too large to chart directlyThe rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.';
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('rent & rates');
  await studio.getByRole('button', { name: 'Search' }).click();
  await expect.poll(() => location.hash).toBe('#/new/find?q=rent%20%26%20rates');
  await expectResults(CONSUMER_PRICE_INDEX, cpi);
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('income');
  await studio.getByRole('button', { name: 'Search' }).click();
  await expect.poll(() => location.hash).toBe('#/new/find?q=income');
  await expectResults(FAIR_MARKET_RENTS, rents);
  history.back();
  await expect.poll(() => location.hash).toBe('#/new/find?q=rent%20%26%20rates');
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('rent & rates');
  await expectResults(CONSUMER_PRICE_INDEX, cpi);
  history.forward();
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('income');
  await expectResults(FAIR_MARKET_RENTS, rents);
  history.back();
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('rent & rates');
  await expectResults(CONSUMER_PRICE_INDEX, cpi);
  history.back();
  await expect.poll(() => location.hash).toBe('#/new');
  await expect.element(studio.getByRole('heading', { name: 'New chart' })).toBeVisible();
  history.forward();
  await expectResults(CONSUMER_PRICE_INDEX, cpi);
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['rent & rates'], limit_per_query: 10 },
    { queries: ['income'], limit_per_query: 10 },
  ]);
  // An explicit submit of an answered question spends another search, without a history entry.
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await expect
    .poll(() => requests.map((request) => request.body))
    .toEqual([
      { queries: ['rent & rates'], limit_per_query: 10 },
      { queries: ['income'], limit_per_query: 10 },
      { queries: ['rent & rates'], limit_per_query: 10 },
    ]);
  await expectResults(CONSUMER_PRICE_INDEX, cpi);
});

test.each([
  '',
  '   ',
  'x'.repeat(2000),
])('invalid route query %s sends no search', async (query) => {
  const { requests } = stubOpenData({ [path]: () => discoverResponse([]) });
  const studio = await renderStudio({ hash: `#/new/find?q=${encodeURIComponent(query)}` });
  await expect.element(studio.getByRole('textbox', { name: 'Search public data' })).toHaveValue('');
  expect(requests).toEqual([]);
});

test('malformed percent escapes open the page without crashing', async () => {
  const { requests } = stubOpenData({ [path]: () => discoverResponse([]) });
  const studio = await renderStudio({ hash: '#/new/find?q=%E0%A4%A' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('%E0%A4%A');
  await expect
    .element(studio.getByRole('status', { name: 'Search status' }))
    .toHaveTextContent('OpenData has nothing on this yet.Request this dataset');
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['%E0%A4%A'], limit_per_query: 10 },
  ]);
});

test('coverage bars use the same clamped axis and selection has a fill and caret without a left rule', async () => {
  const year = new Date().getFullYear();
  const datasets = [
    {
      provider: 'fred',
      slug: 'early',
      name: 'Early',
      temporal_coverage_start: '1960-01-01',
      temporal_coverage_end: '2010-01-01',
    },
    {
      provider: 'fred',
      slug: 'recent',
      name: 'Recent',
      temporal_coverage_start: '2010-01-01',
      temporal_coverage_end: '2024-01-01',
    },
    {
      provider: 'fred',
      slug: 'today',
      name: 'Today',
      temporal_coverage_start: '2020-01-01',
      temporal_coverage_end: `${year}-01-01`,
    },
  ];
  stubOpenData({ [path]: () => discoverResponse(datasets) });
  const studio = await renderStudio({ hash: '#/new/find?q=coverage' });
  const list = studio.getByRole('listbox', { name: 'Search results' });
  const selected = list.getByRole('option', { name: /Early/ });
  await expect.element(selected).toHaveAttribute('aria-selected', 'true');
  const bars = ['Early', 'Recent', 'Today'].map((name) =>
    list.getByRole('option', { name, exact: true }),
  );
  const extents = bars.map((bar) => {
    const svg = bar.element().querySelector('svg[role="img"]');
    if (!svg) throw new Error('Coverage bar is missing');
    const rect = svg.lastElementChild;
    if (!(rect instanceof SVGRectElement)) throw new Error('Coverage bar is missing');
    return [Number(rect.getAttribute('x')), Number(rect.getAttribute('width'))];
  });
  const scale = 100 / (year + 1 - 1980);
  expect(extents[0][0]).toBeCloseTo(0);
  expect(extents[0][1]).toBeCloseTo(31 * scale);
  expect(extents[1][0]).toBeCloseTo(30 * scale);
  expect(extents[1][1]).toBeCloseTo(15 * scale);
  expect(extents[2][0]).toBeCloseTo(40 * scale);
  expect(extents[2][1]).toBeCloseTo((year + 1 - 2020) * scale);
  const row = selected.element();
  const probe = document.createElement('span');
  probe.style.backgroundColor = 'var(--panel)';
  document.body.append(probe);
  expect(getComputedStyle(row).backgroundColor).toBe(getComputedStyle(probe).backgroundColor);
  probe.remove();
  const caret = selected.element().querySelector('svg[data-icon="caret-right"]');
  if (!caret) throw new Error('Selected row is missing its caret');
  expect(getComputedStyle(caret).visibility).toBe('visible');
  for (const element of [list.element(), ...list.element().querySelectorAll('*')]) {
    const style = getComputedStyle(element);
    expect(style.borderLeftWidth).toBe('0px');
    expect(style.boxShadow).not.toContain('inset');
  }
});

test('a new result list selects its first row after a different selection', async () => {
  const { requests } = stubOpenData({
    [path]: (request) =>
      discoverResponse(
        searchedQuery(request) === 'rent'
          ? [FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]
          : [FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX],
      ),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const list = studio.getByRole('listbox', { name: 'Search results' });
  await list.getByRole('option', { name: /BLS Consumer Price Index/ }).click();
  await expect
    .element(list.getByRole('option', { name: /BLS Consumer Price Index/ }))
    .toHaveAttribute('aria-selected', 'true');
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('other');
  await studio.getByRole('button', { name: 'Search' }).click();
  await expect.poll(() => location.hash).toBe('#/new/find?q=other');
  await expect.poll(() => requests.length).toBe(2);
  await expect
    .element(list.getByRole('option', { name: /HUD Fair Market Rents/ }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Dataset detail' })
        .getByRole('heading', { name: 'HUD Fair Market Rents' }),
    )
    .toBeVisible();
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['rent'], limit_per_query: 10 },
    { queries: ['other'], limit_per_query: 10 },
  ]);
});

test('a pending chart keeps its selected row and disables the action until it opens', async () => {
  stubOpenData({ [path]: () => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]) });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const list = studio.getByRole('listbox', { name: 'Search results' });
  await expect
    .element(list.getByRole('option', { name: /HUD Fair Market Rents/ }))
    .toHaveAttribute('aria-selected', 'true');
  const release = await holdChartWrites();
  try {
    await studio.getByRole('button', { name: 'Use this dataset' }).click();
    await expect.element(studio.getByRole('button', { name: 'Creating chart' })).toBeDisabled();
    await list.getByRole('option', { name: /BLS Consumer Price Index/ }).click();
    expect(
      list
        .getByRole('option', { name: /HUD Fair Market Rents/ })
        .element()
        .getAttribute('aria-selected'),
    ).toBe('true');
    await expect
      .element(
        studio
          .getByRole('region', { name: 'Dataset detail' })
          .getByRole('heading', { name: 'HUD Fair Market Rents' }),
      )
      .toBeVisible();
  } finally {
    await release();
  }
  await expect.poll(() => location.hash).toMatch(/\/data$/);
});

test('reversed and future coverage stays within the axis and sample values retain their full text', async () => {
  const long = 'long value '.repeat(40);
  const dataset = {
    provider: 'fred',
    slug: 'future',
    name: 'Future values',
    temporal_coverage_start: '2099-01-01',
    temporal_coverage_end: '1970-01-01',
    columns: [
      { name: 'examples', type: 'Text', sample_values: [{ key: 'value' }, long, 5, 'omitted'] },
    ],
  };
  stubOpenData({ [path]: () => discoverResponse([dataset]) });
  const studio = await renderStudio({ hash: '#/new/find?q=future' });
  const bar = studio
    .getByRole('region', { name: 'Dataset detail' })
    .getByRole('img', { name: `Covers 1980 to ${new Date().getFullYear()}` });
  await expect.element(bar).toBeVisible();
  const rect = bar.element().lastElementChild;
  if (!(rect instanceof SVGRectElement)) throw new Error('Coverage bar is missing');
  expect([Number(rect.getAttribute('x')), Number(rect.getAttribute('width'))]).toEqual([0, 100]);
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  const cell = detail.getByRole('cell', { name: `{"key":"value"}, ${long}, 5` });
  await expect.element(cell).toHaveAttribute('title', `{"key":"value"}, ${long}, 5`);
  await expect
    .element(detail.getByRole('table'))
    .toHaveTextContent(`NameTypeSample valuesexamplesText{"key":"value"}, ${long}, 5`);
});

test.each([
  '#/new',
  '#/new/find',
])('search fields limit typing to 500 characters on %s', async (hash) => {
  const { requests } = stubOpenData({ [path]: () => discoverResponse([]) });
  const studio = await renderStudio({ hash });
  const field = studio.getByRole('textbox', { name: 'Search public data' });
  await field.click();
  await studio.userEvent.type(field, 'x'.repeat(501));
  await expect.element(field).toHaveValue('x'.repeat(500));
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`#/new/find?q=${'x'.repeat(500)}`);
  await expect
    .element(studio.getByRole('status', { name: 'Search status' }))
    .toHaveTextContent('OpenData has nothing on this yet.Request this dataset');
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['x'.repeat(500)], limit_per_query: 10 },
  ]);
});

test('each result is named only by its dataset name', async () => {
  stubOpenData({ [path]: () => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]) });
  const studio = await renderStudio({ hash: '#/new/find?q=names' });
  const list = studio.getByRole('listbox', { name: 'Search results' });
  for (const dataset of [FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX])
    await expect
      .element(list.getByRole('option', { name: dataset.name, exact: true }))
      .toHaveAccessibleName(dataset.name);
});

test('a single year has visible coverage in the detail', async () => {
  stubOpenData({
    [path]: () =>
      discoverResponse([
        {
          provider: 'fred',
          slug: 'one-year',
          name: 'One year',
          temporal_coverage_start: '2020-01-01',
          temporal_coverage_end: '2020-12-31',
        },
      ]),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=single' });
  const bar = studio
    .getByRole('region', { name: 'Dataset detail' })
    .getByRole('img', { name: 'Covers 2020 to 2020' });
  await expect.element(bar).toBeVisible();
  const rect = bar.element().lastElementChild;
  if (!(rect instanceof SVGRectElement)) throw new Error('Coverage bar is missing');
  expect([Number(rect.getAttribute('x')), Number(rect.getAttribute('width'))]).toEqual([
    (40 / (new Date().getFullYear() + 1 - 1980)) * 100,
    100 / (new Date().getFullYear() + 1 - 1980),
  ]);
});

test('plain text pasted on a result row fills search without searching', async () => {
  const { requests } = stubOpenData({ [path]: () => discoverResponse([CONSUMER_PRICE_INDEX]) });
  const studio = await renderStudio({ hash: '#/new/find?q=paste' });
  const row = studio.getByRole('option', { name: /BLS Consumer Price Index/ });
  await row.click();
  await paste(await row.findElement(), 'rent by state');
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('rent by state');
  expect(location.hash).toBe('#/new/find?q=paste');
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['paste'], limit_per_query: 10 },
  ]);
});

test('a table pasted on a result row creates the complete chart and opens Data', async () => {
  stubOpenData({ [path]: () => discoverResponse([CONSUMER_PRICE_INDEX]) });
  const studio = await renderStudio({ hash: '#/new/find?q=paste' });
  const row = studio.getByRole('option', { name: /BLS Consumer Price Index/ });
  await row.click();
  await paste(await row.findElement(), 'country\tvalue\nJapan\t84.7\nBrazil\t75.8');
  const grid = studio.getByRole('grid', { name: 'Data editor', exact: true });
  await expect.element(grid).toBeVisible();
  expect(
    grid
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Row', 'country', 'value']);
  expect(
    grid
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Japan', '84.7', 'Brazil', '75.8']);
  expect(location.hash).toMatch(/\/data$/);
});

test('storage unavailable shows its notice above public data search', async () => {
  const original = IDBFactory.prototype.open;
  const denied = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
    this: IDBFactory,
    name,
    version,
  ) {
    if (name === 'openstudio') throw new DOMException('Denied', 'SecurityError');
    return original.call(this, name, version);
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => {
    denied.mockRestore();
    warn.mockRestore();
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  const notice = studio
    .getByRole('main')
    .getByText('This browser is not keeping charts', { exact: true });
  await expect.element(notice).toBeVisible();
  await expect
    .element(
      studio.getByRole('main').getByText('Download projects to save your work.', { exact: true }),
    )
    .toBeVisible();
  const box = await studio
    .getByRole('textbox', { name: 'Search public data', exact: true })
    .findElement();
  expect(
    (await notice.findElement()).compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test('a column type that names an object property is shown as sent', async () => {
  stubOpenData({
    [path]: () =>
      discoverResponse([
        {
          provider: 'fred',
          slug: 'odd-types',
          name: 'Odd types',
          columns: [
            { name: 'value', type: '__proto__', sample_values: [] },
            { name: 'label', type: 'constructor', sample_values: [] },
          ],
        },
      ]),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=odd' });
  const table = studio.getByRole('region', { name: 'Dataset detail' }).getByRole('table');
  await expect
    .element(table)
    .toHaveTextContent('NameTypeSample valuesvalue__proto__labelconstructor');
});

test('Back during chart creation restores the earlier result and releases pending controls', async () => {
  stubOpenData({
    [path]: (request) =>
      discoverResponse(
        searchedQuery(request) === 'first' ? [CONSUMER_PRICE_INDEX] : [FAIR_MARKET_RENTS],
      ),
  });
  const studio = await renderStudio({ hash: '#/new/find?q=first' });
  await expect
    .element(studio.getByRole('option', { name: CONSUMER_PRICE_INDEX.name, exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('second');
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await expect
    .element(studio.getByRole('option', { name: FAIR_MARKET_RENTS.name, exact: true }))
    .toBeVisible();
  const release = await holdChartWrites();
  try {
    await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Creating chart', exact: true }))
      .toBeDisabled();
    history.back();
    await expect
      .element(studio.getByRole('option', { name: CONSUMER_PRICE_INDEX.name, exact: true }))
      .toBeVisible();
  } finally {
    await release();
  }
  await expect
    .element(studio.getByRole('button', { name: 'Use this dataset', exact: true }))
    .toBeEnabled();
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('first');
  expect(location.hash).toBe('#/new/find?q=first');
});
