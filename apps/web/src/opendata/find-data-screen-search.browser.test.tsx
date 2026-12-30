/** Exercises the Find public data screen's route query, result list, keyboard selection, search history, pastes and Back. */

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
import { path } from './find-data-screen.test-support';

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
      'HUD Fair Market RentsU.S. Department of Housing and Urban DevelopmentView on OpenDataRows203,795Period2005–2025EveryYearlyGeographyStatesUpdatedOct 1, 2025The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.LimitationsEstimates for small counties are based on the nearest metro area.Rents are set once a year.ColumnsNameTypeSample valuesstateTextAlabama, Alaska, ArizonayearDate2020, 2021rentNumber1200unitTextUSDextraText{"a":1}This creates an empty draft. Connect OpenData to get rows. The assistant shows any connection it still needs. Press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.Use this dataset',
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
      'Sparse dataFREDView on OpenDataThis creates an empty draft. Connect OpenData to get rows. The assistant shows any connection it still needs. Press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.Use this dataset',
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

test.each(['', '   ', 'x'.repeat(2000)])(
  'invalid route query %s sends no search',
  async (query) => {
    const { requests } = stubOpenData({ [path]: () => discoverResponse([]) });
    const studio = await renderStudio({ hash: `#/new/find?q=${encodeURIComponent(query)}` });
    await expect
      .element(studio.getByRole('textbox', { name: 'Search public data' }))
      .toHaveValue('');
    expect(requests).toEqual([]);
  },
);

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

test.each(['#/new', '#/new/find'])(
  'search fields limit typing to 500 characters on %s',
  async (hash) => {
    const { requests } = stubOpenData({ [path]: () => discoverResponse([]) });
    const studio = await renderStudio({ hash });
    const field = studio.getByRole('textbox', { name: 'Search public data' });
    // Only the keys around the limit matter. Typing all 501 takes a loaded runner past the timeout.
    await field.fill('x'.repeat(499));
    await studio.userEvent.type(field, 'xx');
    await expect.element(field).toHaveValue('x'.repeat(500));
    await studio.getByRole('button', { name: 'Search', exact: true }).click();
    await expect.poll(() => location.hash).toBe(`#/new/find?q=${'x'.repeat(500)}`);
    await expect
      .element(studio.getByRole('status', { name: 'Search status' }))
      .toHaveTextContent('OpenData has nothing on this yet.Request this dataset');
    expect(requests.map((request) => request.body)).toEqual([
      { queries: ['x'.repeat(500)], limit_per_query: 10 },
    ]);
  },
);

test('each result is named only by its dataset name', async () => {
  stubOpenData({ [path]: () => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]) });
  const studio = await renderStudio({ hash: '#/new/find?q=names' });
  const list = studio.getByRole('listbox', { name: 'Search results' });
  for (const dataset of [FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX])
    await expect
      .element(list.getByRole('option', { name: dataset.name, exact: true }))
      .toHaveAccessibleName(dataset.name);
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
