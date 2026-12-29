/** Public-data waits and independent scrolling through the real new-chart flow. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { paste } from '../test/clipboard';
import {
  CONSUMER_PRICE_INDEX,
  type DatasetJson,
  discoverResponse,
  MEDIAN_HOUSEHOLD_INCOME,
  STATE_UNEMPLOYMENT,
  searchedQuery,
  stubOpenData,
} from '../test/opendata';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

const path = '/v1/discover/batch';
type Studio = Awaited<ReturnType<typeof renderStudio>>;

function options(studio: Studio) {
  return studio.getByRole('listbox', { name: 'Search results' }).getByRole('option');
}

function optionText(studio: Studio) {
  return options(studio)
    .elements()
    .map((option) => option.textContent);
}

function expectInViewport(element: Element) {
  const rect = element.getBoundingClientRect();
  expect(rect.top).toBeGreaterThanOrEqual(0);
  expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
}

const columns = Array.from({ length: 40 }, (_, index) => ({
  name: `rent_estimate_for_bedroom_category_${index + 1}`,
  type: index === 39 ? 'timestamp with time zone' : 'boolean',
  sample_values: [true, false],
}));
const datasets: DatasetJson[] = Array.from({ length: 10 }, (_, index) => ({
  ...CONSUMER_PRICE_INDEX,
  slug: `rent-${index + 1}`,
  name: `Public rent estimates by county and bedroom category over the last twenty years, dataset ${index + 1}`,
  columns,
  known_limitations: Array.from(
    { length: 12 },
    (_, item) => `Limitation ${item + 1}: County estimates use the nearest metro area.`,
  ),
}));
datasets[4] = { provider: 'fred', slug: 'sparse', name: 'Sparse data' };

async function tenResults() {
  stubOpenData({ [path]: () => discoverResponse(datasets) });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  await expect.element(options(studio).first()).toHaveAttribute('aria-selected', 'true');
  return studio;
}

test('loading replaces stale results until the new full option list arrives', async () => {
  const answer = Promise.withResolvers<Response>();
  stubOpenData({
    [path]: (request) =>
      searchedQuery(request) === 'rent'
        ? discoverResponse([CONSUMER_PRICE_INDEX, MEDIAN_HOUSEHOLD_INCOME])
        : answer.promise,
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  await expect.element(detail).toBeVisible();
  // React Aria's ListBox fills its options in a pass after the detail beside it appears.
  await expect
    .poll(() => optionText(studio))
    .toEqual([
      'BLS Consumer Price IndexNo periodBureau of Labor Statistics · 3,000 rowsHow much more or less things cost each month than they did in 1982 to 1984.',
      'Census Median Household IncomeNo periodU.S. Census Bureau · 612 rowsThe middle household income in each state, year by year.',
    ]);
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('jobs');
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  const searching = studio.getByRole('status', { name: 'Search status', exact: true });
  await expect.poll(() => searching.element().textContent).toBe('Searching public data');
  await expect.element(searching.getByRole('status')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('listbox', { name: 'Search results' }))
    .not.toBeInTheDocument();
  await expect.element(detail).not.toBeInTheDocument();
  answer.resolve(
    discoverResponse([STATE_UNEMPLOYMENT, MEDIAN_HOUSEHOLD_INCOME, CONSUMER_PRICE_INDEX]),
  );
  await expect.element(options(studio).first()).toHaveAttribute('aria-selected', 'true');
  expect(optionText(studio)).toEqual([
    'BLS State UnemploymentNo periodBureau of Labor Statistics · 9,800 rowsThe share of each state’s workers who are looking for a job.',
    'Census Median Household IncomeNo periodU.S. Census Bureau · 612 rowsThe middle household income in each state, year by year.',
    'BLS Consumer Price IndexNo periodBureau of Labor Statistics · 3,000 rowsHow much more or less things cost each month than they did in 1982 to 1984.',
  ]);
  expect(searching.element().textContent).toBe(
    '3 datasets found. The bar shows the years each one covers, from 1980 to today.',
  );
});

test('columns scroll on their own and the action stays in view for long and sparse details', async () => {
  const studio = await tenResults();
  const heading = studio.getByRole('heading', { name: 'Public data', exact: true });
  const top = heading.element().getBoundingClientRect().top;
  const action = studio.getByRole('button', { name: 'Use this dataset' });
  expectInViewport(action.element());
  await expect
    .element(action)
    .toHaveAccessibleDescription(
      'This creates an empty draft. Connect OpenData to get rows. The assistant shows any connection it still needs. Press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.',
    );
  const actionTop = action.element().getBoundingClientRect().top;
  const last = studio.getByRole('option', { name: datasets[9].name, exact: true });
  expect(last.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    studio.getByRole('listbox', { name: 'Search results' }).element().getBoundingClientRect()
      .bottom,
  );
  last.element().scrollIntoView();
  await expect.poll(() => heading.element().getBoundingClientRect().top).toBe(top);
  expectInViewport(last.element());
  expectInViewport(action.element());
  await last.click();
  await expect.element(last).toHaveAttribute('aria-selected', 'true');
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  const lastRow = detail.getByRole('row', {
    name: 'rent_estimate_for_bedroom_category_40 timestamp with time zone true, false',
  });
  expect(lastRow.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight);
  lastRow.element().scrollIntoView();
  await expect.poll(() => heading.element().getBoundingClientRect().top).toBe(top);
  expectInViewport(lastRow.element());
  expectInViewport(action.element());
  expect(action.element().getBoundingClientRect().top).toBe(actionTop);
  expect(
    detail
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([
    'NameTypeSample values',
    ...columns.map(
      (column) =>
        `${column.name}${column.type === 'boolean' ? 'Yes or no' : column.type}true, false`,
    ),
  ]);
  await expect
    .element(detail.getByRole('cell', { name: 'timestamp with time zone', exact: true }))
    .toHaveAttribute('title', 'timestamp with time zone');
  const sparse = studio.getByRole('option', { name: 'Sparse data', exact: true });
  await sparse.click();
  await expect.element(sparse).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(detail.getByRole('heading', { name: 'Sparse data', exact: true }))
    .toBeVisible();
  expect(detail.element().textContent).toBe(
    'Sparse dataFREDView on OpenDataThis creates an empty draft. Connect OpenData to get rows. The assistant shows any connection it still needs. Press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.Use this dataset',
  );
  expectInViewport(action.element());
  expect(action.element().getBoundingClientRect().top).toBe(actionTop);
  expect(heading.element().getBoundingClientRect().top).toBe(top);
});

test('a create-chart failure stays beside the action while the results list is at its end', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const studio = await tenResults();
  const heading = studio.getByRole('heading', { name: 'Public data', exact: true });
  const top = heading.element().getBoundingClientRect().top;
  const last = studio.getByRole('option', { name: datasets[9].name, exact: true });
  expect(last.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    studio.getByRole('listbox', { name: 'Search results' }).element().getBoundingClientRect()
      .bottom,
  );
  last.element().scrollIntoView();
  await last.click();
  failChartWrites();
  const action = studio.getByRole('button', { name: 'Use this dataset' });
  await action.click();
  const notice = studio.getByRole('alert');
  await expect
    .element(notice)
    .toHaveTextContent(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  await expect.element(notice).toBeVisible();
  expectInViewport(notice.element());
  expectInViewport(action.element());
  expectInViewport(last.element());
  expect(heading.element().getBoundingClientRect().top).toBe(top);
  // The failure belongs to the fixed action area, directly above the button.
  const noticeRect = notice.element().getBoundingClientRect();
  const actionRect = action.element().getBoundingClientRect();
  const detailRect = studio
    .getByRole('region', { name: 'Dataset detail' })
    .element()
    .getBoundingClientRect();
  expect(actionRect.top - noticeRect.bottom).toBeGreaterThanOrEqual(8);
  const captionRect = studio
    .getByRole('region', { name: 'Dataset detail' })
    .getByText(
      'This creates an empty draft. Connect OpenData to get rows. The assistant shows any connection it still needs. Press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.',
      { exact: true },
    )
    .element()
    .getBoundingClientRect();
  expect(noticeRect.top - captionRect.bottom).toBeGreaterThanOrEqual(8);
  expect(noticeRect.left).toBeGreaterThanOrEqual(detailRect.left);
  expect(noticeRect.right).toBeLessThanOrEqual(detailRect.right);
  expect(log.mock.calls.map(([message]) => message)).toEqual(['Could not create the chart.']);
});

test('the Working specimen announces only its live form as a named status', async () => {
  const studio = await renderStudio({ hash: '#/specimen' });
  const specimen = studio.getByRole('region', { name: 'Working indicator', exact: true });
  const status = specimen.getByRole('status', { name: 'Searching public data', exact: true });
  await expect.element(status).toBeVisible();
  expect(status.element().textContent).toBe('Searching public data');
  const quiet = specimen.getByText('Checking the data', { exact: true });
  await expect.element(quiet).toBeVisible();
  await expect.element(quiet).not.toHaveAttribute('role');
  await expect.element(quiet).not.toHaveAttribute('aria-label');
  expect(
    specimen
      .getByRole('status')
      .elements()
      .map((element) => element.textContent),
  ).toEqual(['Searching public data']);
});

test.each(['no results', 'results', 'search field'] as const)(
  'a failed table paste stays at page level with %s',
  async (surface) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    stubOpenData({
      [path]: () => discoverResponse([CONSUMER_PRICE_INDEX, MEDIAN_HOUSEHOLD_INCOME]),
    });
    const studio = await renderStudio({
      hash: surface === 'no results' ? '#/new/find' : '#/new/find?q=rent',
    });
    const detail = studio.getByRole('region', { name: 'Dataset detail' });
    if (surface !== 'no results') await expect.element(detail).toBeVisible();
    failChartWrites();
    await paste(
      surface === 'search field'
        ? studio.getByRole('textbox', { name: 'Search public data' }).element()
        : document.body,
      'country\tvalue\nJapan\t84.7\nBrazil\t75.8',
    );
    const failure = studio.getByRole('region', { name: 'Chart creation failure' });
    const notice = failure.getByRole('alert');
    await expect
      .poll(() => notice.element().textContent)
      .toBe(
        'Could not create the chartThis browser is out of space; download a project or delete charts.',
      );
    await expect.element(notice).toBeVisible();
    expectInViewport(notice.element());
    if (surface !== 'no results') {
      await expect.element(detail.getByRole('alert')).not.toBeInTheDocument();
      expect(failure.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
        studio.getByRole('listbox', { name: 'Search results' }).element().getBoundingClientRect()
          .top,
      );
    }
    expect(log.mock.calls.map(([message]) => message)).toEqual(['Could not create the chart.']);
  },
);

test('a dataset failure follows its action when another dataset is selected', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  stubOpenData({ [path]: () => discoverResponse([CONSUMER_PRICE_INDEX, MEDIAN_HOUSEHOLD_INCOME]) });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  await expect
    .element(detail.getByRole('heading', { name: CONSUMER_PRICE_INDEX.name }))
    .toBeVisible();
  failChartWrites();
  await detail.getByRole('button', { name: 'Use this dataset' }).click();
  await expect
    .poll(() => detail.getByRole('alert').element().textContent)
    .toBe(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  const failure = studio.getByRole('region', { name: 'Chart creation failure' });
  await expect.element(failure).not.toBeInTheDocument();
  await studio.getByRole('option', { name: MEDIAN_HOUSEHOLD_INCOME.name, exact: true }).click();
  await expect
    .element(detail.getByRole('heading', { name: MEDIAN_HOUSEHOLD_INCOME.name }))
    .toBeVisible();
  await expect
    .poll(() => failure.getByRole('alert').element().textContent)
    .toBe(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  await expect.element(detail.getByRole('alert')).not.toBeInTheDocument();
  expect(failure.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    studio.getByRole('listbox', { name: 'Search results' }).element().getBoundingClientRect().top,
  );
  await studio.getByRole('option', { name: CONSUMER_PRICE_INDEX.name, exact: true }).click();
  await expect
    .poll(() => detail.getByRole('alert').element().textContent)
    .toBe(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  await expect.element(failure).not.toBeInTheDocument();
  await paste(document.body, 'country\tvalue\nJapan\t84.7\nBrazil\t75.8');
  await expect
    .poll(() => failure.getByRole('alert').element().textContent)
    .toBe(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  await expect.element(detail.getByRole('alert')).not.toBeInTheDocument();
  expect(log.mock.calls.map(([message]) => message)).toEqual([
    'Could not create the chart.',
    'Could not create the chart.',
  ]);
});
