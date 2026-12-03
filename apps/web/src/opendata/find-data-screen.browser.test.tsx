/** The public-data search route through the real application. */

import { expect, onTestFinished, test, vi } from 'vitest';
import {
  CONSUMER_PRICE_INDEX,
  discoverResponse,
  FAIR_MARKET_RENTS,
  searchedQuery,
  signupRequiredResponse,
  stubOpenData,
} from '../test/opendata';
import { holdChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { CONNECT_SESSION } from './connect-names';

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

test('ten rows show full and sparse summaries, and keyboard selection updates the full detail', async () => {
  const full = {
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
  const sparse = { provider: 'fred', slug: 'sparse', name: 'Sparse data' };
  const others = Array.from({ length: 9 }, (_, index) => ({
    provider: 'fred',
    slug: `item-${index}`,
    name: `Item ${index}`,
  }));
  const { requests } = stubOpenData({ [path]: () => discoverResponse([full, sparse, ...others]) });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const list = studio.getByRole('listbox', { name: 'Search results' });
  await expect
    .element(list.getByRole('option', { name: /HUD Fair Market Rents/ }))
    .toHaveAttribute('aria-selected', 'true');
  expect(
    list
      .getByRole('option')
      .elements()
      .map((element) => element.textContent),
  ).toEqual([
    'HUD Fair Market Rents2005–2025U.S. Department of Housing and Urban Development · 203,795 rows, too large to chart directly · Yearly · StatesThe rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.stateyearrentunit+1 more',
    'Sparse dataNo periodFRED',
    ...others.slice(0, 8).map((item) => `${item.name}No periodFRED`),
  ]);
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  await expect
    .element(detail)
    .toHaveTextContent(
      'HUD Fair Market RentsU.S. Department of Housing and Urban DevelopmentView on OpenDataRows203,795Period2005–2025EveryYearlyGeographyStatesUpdatedOct 1, 2025The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.LimitationsEstimates for small counties are based on the nearest metro area.Rents are set once a year.ColumnsNameTypeSample valuesstateTextAlabama, Alaska, ArizonayearDate2020, 2021rentNumber1200unitTextUSDextraText{"a":1}Use this datasetOpens a new chart with the assistant. Nothing is sent to a model until you send it.',
    );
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
  await studio.userEvent.keyboard('{End}');
  await expect
    .element(list.getByRole('option', { name: /Item 7/ }))
    .toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('{Home}');
  await expect
    .element(list.getByRole('option', { name: /HUD Fair Market Rents/ }))
    .toHaveAttribute('aria-selected', 'true');
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['rent'], limit_per_query: 10 },
  ]);
});

test('search history restores each query and Back reaches New chart', async () => {
  const { requests } = stubOpenData({ [path]: () => discoverResponse([CONSUMER_PRICE_INDEX]) });
  const studio = await renderStudio({ hash: '#/new' });
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('rent & rates');
  await studio.getByRole('button', { name: 'Search' }).click();
  await expect.poll(() => location.hash).toBe('#/new/find?q=rent%20%26%20rates');
  await expect
    .element(studio.getByRole('option', { name: /BLS Consumer Price Index/ }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('income');
  await studio.getByRole('button', { name: 'Search' }).click();
  await expect.poll(() => location.hash).toBe('#/new/find?q=income');
  await expect.poll(() => requests.length).toBe(2);
  history.back();
  await expect.poll(() => location.hash).toBe('#/new/find?q=rent%20%26%20rates');
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue('rent & rates');
  await expect.poll(() => requests.length).toBe(3);
  history.back();
  await expect.poll(() => location.hash).toBe('#/new');
  await expect.element(studio.getByRole('heading', { name: 'New chart' })).toBeVisible();
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['rent & rates'], limit_per_query: 10 },
    { queries: ['income'], limit_per_query: 10 },
    { queries: ['rent & rates'], limit_per_query: 10 },
  ]);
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
    .toHaveValue('�%A');
  await expect
    .element(studio.getByRole('status', { name: 'Search status' }))
    .toHaveTextContent('OpenData has nothing on this yet.Request this dataset');
  expect(requests.map((request) => request.body)).toEqual([
    { queries: ['�%A'], limit_per_query: 10 },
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
  const bars = [
    list.getByRole('img', { name: 'Covers 1960 to 2010' }),
    list.getByRole('img', { name: 'Covers 2010 to 2024' }),
    list.getByRole('img', { name: `Covers 2020 to ${year}` }),
  ];
  const extents = bars.map((bar) => {
    const svg = bar.element();
    const rect = svg.lastElementChild;
    if (!(rect instanceof SVGRectElement)) throw new Error('Coverage bar is missing');
    return [Number(rect.getAttribute('x')), Number(rect.getAttribute('width'))];
  });
  const scale = 100 / (year - 1980);
  expect(extents[0][0]).toBeCloseTo(0);
  expect(extents[0][1]).toBeCloseTo(30 * scale);
  expect(extents[1][0]).toBeCloseTo(30 * scale);
  expect(extents[1][1]).toBeCloseTo(14 * scale);
  expect(extents[2][0]).toBeCloseTo(40 * scale);
  expect(extents[2][1]).toBeCloseTo((year - 2020) * scale);
  const row = selected.element();
  const probe = document.createElement('span');
  probe.style.backgroundColor = 'var(--panel)';
  document.body.append(probe);
  expect(getComputedStyle(row).backgroundColor).toBe(getComputedStyle(probe).backgroundColor);
  probe.remove();
  await expect.element(selected.getByRole('img', { name: 'Selected dataset' })).toBeVisible();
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
  const list = studio.getByRole('listbox', { name: 'Search results' });
  const bar = list.getByRole('img', { name: 'Covers 2099 to 1970' });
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

test('a blocked popup offers same-tab connection with the current search as its return address', async () => {
  vi.stubGlobal('open', () => null);
  onTestFinished(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  stubOpenData({ [path]: () => signupRequiredResponse('https://tryopendata.ai/sign-up') });
  const studio = await renderStudio({ hash: '#/new/find?q=rent%20by%20state' });
  await studio.getByRole('button', { name: 'Sign up free' }).click();
  const sameTab = studio.getByRole('button', { name: 'Connect in this tab' });
  await expect.element(sameTab).toBeVisible();
  let destination = '';
  const beforeLeave = (event: BeforeUnloadEvent) => {
    const saved = sessionStorage.getItem(CONNECT_SESSION);
    if (saved) destination = JSON.parse(saved).returnTo;
    event.preventDefault();
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', beforeLeave);
  try {
    await sameTab.click();
    await expect.poll(() => destination).not.toBe('');
    expect(new URL(destination).hash).toBe('#/new/find?q=rent%20by%20state');
  } finally {
    window.removeEventListener('beforeunload', beforeLeave);
  }
});
