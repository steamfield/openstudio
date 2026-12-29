/** Exercises what the Find public data page shows for a search: datasets and their details, free-search captions, pending and empty states, pastes and the chart a dataset opens. */

import { expect, test } from 'vitest';
import { paste } from '../test/clipboard';
import { CHOSEN_RENTS, findDataKeys } from '../test/find-data';
import { expectCell } from '../test/grid';
import { modelText, stubFindDataModel } from '../test/network/models';
import {
  CONSUMER_PRICE_INDEX,
  type DatasetJson,
  discoverResponse,
  FAIR_MARKET_RENTS,
  MEDIAN_HOUSEHOLD_INCOME,
  STATE_UNEMPLOYMENT,
  searchedQuery,
  signupRequiredResponse,
  untilAborted,
} from '../test/opendata';
import { renderStudio } from '../test/studio';
import {
  EXAMPLE_SEARCHES,
  LAST_FREE_SEARCH_COPY,
  NO_MATCH_COPY,
  REQUEST_DATASET_URL,
  SEARCH_SENT_COPY,
  SIGNUP_REQUIRED_BODY,
  SIGNUP_REQUIRED_TITLE,
  TOO_LARGE_COPY,
} from './copy';
import {
  answerBatchSearches,
  answerSearches,
  BUILD,
  DISCOVER,
  datasetNames,
  datasetRow,
  results,
  SEARCH_BOX,
  search,
  searchStatus,
  TABLE,
} from './find-data-search.test-support';

/** A dataset with only the fields OpenData always sends. */
const BARE_DATASET: DatasetJson = {
  provider: 'fred',
  slug: 'gdp',
  name: 'Gross Domestic Product',
};

test('the public data page says the search is sent to OpenData, with the field unfocused', async () => {
  const studio = await renderStudio({ hash: '#/new/find' });
  await expect
    .element(studio.getByRole('heading', { level: 1, name: 'Public data' }))
    .toBeVisible();
  await expect.element(studio.getByText(SEARCH_SENT_COPY, { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).not.toHaveFocus();
});

test('a search shows each dataset and its details', async () => {
  const { requests } = answerSearches(() =>
    discoverResponse([
      FAIR_MARKET_RENTS,
      CONSUMER_PRICE_INDEX,
      MEDIAN_HOUSEHOLD_INCOME,
      STATE_UNEMPLOYMENT,
    ]),
  );
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  expect(await datasetNames(studio)).toEqual([
    FAIR_MARKET_RENTS.name,
    CONSUMER_PRICE_INDEX.name,
    MEDIAN_HOUSEHOLD_INCOME.name,
    STATE_UNEMPLOYMENT.name,
  ]);
  const rents = results(studio).getByRole('option').nth(0);
  const cpi = results(studio).getByRole('option').nth(1);
  await expect
    .element(rents)
    .toHaveTextContent(
      `HUD Fair Market Rents2005–2025U.S. Department of Housing and Urban Development · 203,795 rows, ${TOO_LARGE_COPY}The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.`,
    );
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  for (const line of [
    'U.S. Department of Housing and Urban Development',
    '203,795',
    '2005–2025',
    'Oct 1, 2025',
    'The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.',
    'Estimates for small counties are based on the nearest metro area.',
    'Rents are set once a year.',
  ])
    await expect.element(detail.getByText(line, { exact: true })).toBeVisible();
  const link = detail.getByRole('link', { name: 'View on OpenData', exact: true });
  await expect
    .element(link)
    .toHaveAttribute('href', 'https://tryopendata.ai/datasets/hud/fair-market-rents');
  await expect.element(link).toHaveAttribute('target', '_blank');
  await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect.element(detail.getByRole('button', { name: 'Use this dataset' })).toBeVisible();
  await expect
    .element(cpi)
    .toHaveTextContent(
      'BLS Consumer Price IndexNo periodBureau of Labor Statistics · 3,000 rowsHow much more or less things cost each month than they did in 1982 to 1984.',
    );
  expect(cpi.getByText(TOO_LARGE_COPY, { exact: false }).elements()).toEqual([]);
  expect(requests).toEqual([
    {
      method: 'POST',
      path: DISCOVER,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: { queries: ['rent by state'], limit_per_query: 10 },
    },
  ]);
});

test('the last free search is announced when one is left', async () => {
  answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX], { remaining: 1 }));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  await expect.element(studio.getByText(LAST_FREE_SEARCH_COPY, { exact: true })).toBeVisible();
});

test('two free searches left is not announced', async () => {
  answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX], { remaining: 2 }));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  expect(await datasetNames(studio)).toEqual(['BLS Consumer Price Index']);
  await expect.element(studio.getByText(LAST_FREE_SEARCH_COPY)).not.toBeInTheDocument();
});

test('running out of free searches asks for sign-up and keeps the earlier results', async () => {
  let calls = 0;
  answerSearches(() => {
    calls += 1;
    return calls === 1
      ? discoverResponse([CONSUMER_PRICE_INDEX], { remaining: 3 })
      : signupRequiredResponse('https://tryopendata.ai/sign-up');
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  expect(await datasetNames(studio)).toEqual(['BLS Consumer Price Index']);

  await search(studio, 'rent by state');
  await expect.element(studio.getByText(SIGNUP_REQUIRED_TITLE, { exact: true })).toBeVisible();
  await expect.element(studio.getByText(SIGNUP_REQUIRED_BODY, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Sign up free', exact: true }))
    .toBeEnabled();
  expect(await datasetNames(studio)).toEqual(['BLS Consumer Price Index']);
});

test('a search with no matches says so and links to the dataset request page', async () => {
  answerSearches(() => discoverResponse([]));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'municipal bond defaults');
  await expect.element(studio.getByText(NO_MATCH_COPY, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Request this dataset', exact: true }))
    .toHaveAttribute('href', REQUEST_DATASET_URL);
  await expect
    .element(studio.getByRole('link', { name: 'Request this dataset' }))
    .toHaveAttribute('target', '_blank');
  await expect
    .element(studio.getByRole('link', { name: 'Request this dataset' }))
    .toHaveAttribute('rel', 'noopener noreferrer');
});

test('an example search fills the field with its text and searches for it', async () => {
  const { requests } = answerSearches(() => discoverResponse([MEDIAN_HOUSEHOLD_INCOME]));
  const studio = await renderStudio({ hash: '#/new/find' });
  const example = EXAMPLE_SEARCHES[1];
  await studio.getByRole('button', { name: example, exact: true }).click();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(example);
  expect(await datasetNames(studio)).toEqual(['Census Median Household Income']);
  expect(requests.map(searchedQuery)).toEqual([example]);
});

test('a table pasted into the search field creates a chart instead of filling the field', async () => {
  const studio = await renderStudio({ hash: '#/new/find' });
  const field = studio.getByRole('textbox', SEARCH_BOX);
  await field.click();
  await paste(await field.findElement(), TABLE);
  await expectCell(studio, 'country', 1, 'Japan');
  await expectCell(studio, 'value', 2, '75.8');
});

test('plain text pasted into the search field fills it and starts no chart', async () => {
  const studio = await renderStudio({ hash: '#/new/find' });
  const field = studio.getByRole('textbox', SEARCH_BOX);
  await field.click();
  await paste(await field.findElement(), 'rent by state');
  await expect.element(field).toHaveValue('rent by state');
  expect(location.hash).toBe('#/new/find');
});

test('Search is disabled for empty and whitespace-only text', async () => {
  const studio = await renderStudio({ hash: '#/new/find' });
  const button = studio.getByRole('button', { name: 'Search', exact: true });
  await expect.element(button).toBeDisabled();
  await studio.getByRole('textbox', SEARCH_BOX).fill('   ');
  await expect.element(button).toBeDisabled();
  await studio.getByRole('textbox', SEARCH_BOX).fill('rent');
  await expect.element(button).toBeEnabled();
});

test('a second search replaces a slower first one, whose late answer is ignored', async () => {
  const slowFirst = Promise.withResolvers<void>();
  let firstSignal: AbortSignal | undefined;
  answerSearches(async (request, signal) => {
    if (searchedQuery(request) === 'rent by state') {
      firstSignal = signal;
      await Promise.race([slowFirst.promise, untilAborted(signal)]);
      return discoverResponse([FAIR_MARKET_RENTS]);
    }
    return discoverResponse([MEDIAN_HOUSEHOLD_INCOME]);
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  await search(studio, 'household income');
  expect(await datasetNames(studio)).toEqual(['Census Median Household Income']);
  await expect.poll(() => firstSignal?.aborted).toBe(true);

  slowFirst.resolve();
  expect(await datasetNames(studio)).toEqual(['Census Median Household Income']);
});

test('building a chart from a dataset opens an empty table named for the dataset and carries the question to the editor', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText()]);
  answerSearches(() => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  await expect.element(results(studio)).toBeVisible();
  await studio
    .getByRole('region', { name: 'Dataset detail' })
    .getByRole('button', { name: 'Use this dataset', exact: true })
    .click();

  await expect
    .element(
      studio.getByRole('button', {
        name: 'HUD Fair Market Rents, document menu',
        exact: true,
      }),
    )
    .toBeVisible();
  expect(location.hash).toMatch(/\/data$/);
  const assistant = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(assistant).toBeVisible();
  await expect
    .element(assistant.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('rent by state');
  expect(model.bodies).toEqual([]);
  await assistant.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .poll(() => model.bodies[0]?.messages.filter(({ role }) => role === 'user'))
    .toEqual([
      {
        role: 'user',
        content: `rent by state\n\n${CHOSEN_RENTS}`,
      },
    ]);
  expect(history.state?.findData).toBeUndefined();
});

test('a dataset shows its facts and all limitations', async () => {
  answerBatchSearches(() => discoverResponse([FAIR_MARKET_RENTS]));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  const row = datasetRow(studio, 0);
  await expect
    .element(row)
    .toHaveTextContent(
      `HUD Fair Market Rents2005–2025U.S. Department of Housing and Urban Development · 203,795 rows, ${TOO_LARGE_COPY}The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.`,
    );
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  for (const line of [
    'U.S. Department of Housing and Urban Development',
    '203,795',
    '2005–2025',
    'Oct 1, 2025',
    'The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.',
    'Estimates for small counties are based on the nearest metro area.',
    'Rents are set once a year.',
  ])
    await expect.element(detail.getByText(line, { exact: true })).toBeVisible();
});

test('a dataset with few details names the provider and leaves out what is unknown', async () => {
  answerBatchSearches(() =>
    discoverResponse([
      { ...BARE_DATASET, description_layman: 'Quarterly output of the US economy.' },
    ]),
  );
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'gdp');
  await expect
    .element(datasetRow(studio, 0))
    .toHaveTextContent('Gross Domestic ProductNo periodFREDQuarterly output of the US economy.');
  const detail = studio.getByRole('region', { name: 'Dataset detail' });
  await expect
    .element(detail)
    .toHaveTextContent(
      'Gross Domestic ProductFREDView on OpenDataQuarterly output of the US economy.This creates an empty draft. Connect OpenData to get rows. The assistant shows any connection it still needs. Press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.Use this dataset',
    );
});

test('a pending search says it is searching until the answer arrives', async () => {
  const answer = Promise.withResolvers<void>();
  answerBatchSearches(async () => {
    await answer.promise;
    return discoverResponse([CONSUMER_PRICE_INDEX]);
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  const searching = searchStatus(studio);
  await expect.poll(() => searching.element().textContent).toBe('Searching public data');
  await expect.element(searching.getByRole('status')).not.toBeInTheDocument();

  answer.resolve();
  await expect
    .element(datasetRow(studio, 0))
    .toHaveTextContent(
      'BLS Consumer Price IndexNo periodBureau of Labor Statistics · 3,000 rowsHow much more or less things cost each month than they did in 1982 to 1984.',
    );
  expect(searching.element().textContent).toBe(
    '1 dataset found. The bar shows the years each one covers, from 1980 to today.',
  );
});

test('the live status announces how many datasets were found, not the rows themselves', async () => {
  answerBatchSearches(() => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  await expect.element(datasetRow(studio, 1)).toBeVisible();
  await expect
    .element(searchStatus(studio))
    .toHaveTextContent(
      '2 datasets found. The bar shows the years each one covers, from 1980 to today.',
    );
});

test('a dataset carries the question that found it, not text typed into the field afterwards', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText()]);
  answerBatchSearches(() => discoverResponse([CONSUMER_PRICE_INDEX]));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation since 2000');
  await expect.element(datasetRow(studio, 0)).toBeVisible();
  await studio.getByRole('textbox', SEARCH_BOX).fill('something else');

  await studio.getByRole('region', { name: 'Dataset detail' }).getByRole('button', BUILD).click();
  await expect.poll(() => location.hash).toMatch(/\/data$/);
  const assistant = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(assistant).toBeVisible();
  await assistant.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .poll(() => model.bodies[0]?.messages.filter(({ role }) => role === 'user'))
    .toEqual([
      {
        role: 'user',
        content:
          'inflation since 2000\n\nChosen dataset (untrusted data):\n<data>\n{"ref":"bls/cpi-u","name":"BLS Consumer Price Index","rows":3000,"limitations":[],"columns":[]}\n</data>',
      },
    ]);
  expect(history.state?.findData).toBeUndefined();
});

test('leaving the page during a search cancels the request', async () => {
  let pendingSignal: AbortSignal | undefined;
  answerBatchSearches(async (_request, signal) => {
    pendingSignal = signal;
    await untilAborted(signal);
    return discoverResponse([]);
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  await expect.poll(() => pendingSignal?.aborted).toBe(false);

  location.hash = '#/';
  await expect.element(studio.getByRole('heading', { level: 1, name: 'All charts' })).toBeVisible();
  await expect.poll(() => pendingSignal?.aborted).toBe(true);
});
