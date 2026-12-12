/** Exercises the Find public data screen's coverage bars, selection, pending charts and unusual dataset fields. */

import { expect, test } from 'vitest';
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
