/**
 * Regressions for the "Find public data" page at `#/new/find`: what a dataset shows field by field,
 * the failure kinds, the pending state, which question a dataset carries, a dataset whose chart can't be
 * saved, and leaving mid-search. Only OpenData's network (and, for one case, IndexedDB's quota)
 * is faked.
 */

import { expect, onTestFinished, test, vi } from 'vitest';
import { findDataKeys, modelText, stubFindDataModel } from '../test/find-data';
import {
  CONSUMER_PRICE_INDEX,
  type DatasetJson,
  discoverResponse,
  FAIR_MARKET_RENTS,
  type OpenDataResponder,
  signupRequiredResponse,
  stubOpenData,
  untilAborted,
} from '../test/opendata';
import { fakeOpenDataPopup } from '../test/opendata-connect';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { TOO_LARGE_COPY } from './copy';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const SEARCH_BOX = { name: 'Search public data', exact: true } as const;
const BUILD = { name: 'Use this dataset', exact: true } as const;

/** A dataset with only the fields OpenData always sends. */
const BARE_DATASET: DatasetJson = {
  provider: 'fred',
  slug: 'gdp',
  name: 'Gross Domestic Product',
};

function answerSearches(responder: OpenDataResponder) {
  return stubOpenData({ '/v1/discover/batch': responder });
}

async function search(studio: Studio, text: string) {
  await studio.getByRole('textbox', SEARCH_BOX).fill(text);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
}

/** The short live line that announces how the latest search went. */
function searchStatus(studio: Studio) {
  return studio.getByRole('status', { name: 'Search status', exact: true });
}

function datasetRow(studio: Studio, index: number) {
  return studio
    .getByRole('listbox', { name: 'Search results', exact: true })
    .getByRole('option')
    .nth(index);
}

test('a dataset shows its facts and all limitations', async () => {
  answerSearches(() => discoverResponse([FAIR_MARKET_RENTS]));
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
  answerSearches(() =>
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
      'Gross Domestic ProductFREDView on OpenDataQuarterly output of the US economy.Use this datasetOpens a new chart with the assistant. Nothing is sent to a model until you send it.',
    );
});

test('a refused search shows OpenData’s reason, and a server failure the unreachable sentence', async () => {
  let calls = 0;
  answerSearches(() => {
    calls += 1;
    return calls === 1
      ? Response.json({ detail: 'Slow down: try again in 30 seconds.' }, { status: 429 })
      : new Response('upstream failed', { status: 502 });
  });
  const studio = await renderStudio({ hash: '#/new/find' });

  await search(studio, 'inflation');
  const reason = studio.getByText('Slow down: try again in 30 seconds.', { exact: true });
  await searchStatus(studio).getByRole('button', { name: 'Details', exact: true }).click();
  await expect.element(reason).toBeVisible();

  await search(studio, 'inflation again');
  await expect
    .element(searchStatus(studio))
    .toHaveTextContent(
      'Couldn’t reach OpenDataCheck your connection and search again.Search againUse your own data',
    );
  await expect.element(reason).not.toBeInTheDocument();
});

test('a pending search says it is searching until the answer arrives', async () => {
  const answer = Promise.withResolvers<void>();
  answerSearches(async () => {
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
  answerSearches(() => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]));
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  await expect.element(datasetRow(studio, 1)).toBeVisible();
  await expect
    .element(searchStatus(studio))
    .toHaveTextContent(
      '2 datasets found. The bar shows the years each one covers, from 1980 to today.',
    );
});

test('a dataset whose chart cannot be saved says why beside the results and can be pressed again', async () => {
  answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX]));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  failChartWrites();

  await studio.getByRole('region', { name: 'Dataset detail' }).getByRole('button', BUILD).click();
  const page = studio.getByRole('main');
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent(
      'Could not create the chartThis browser is out of space; download a project or delete charts.',
    );
  await expect
    .element(studio.getByRole('region', { name: 'Dataset detail' }).getByRole('button', BUILD))
    .toBeEnabled();
  expect(location.hash).toBe('#/new/find?q=inflation');
  expect(log.mock.calls.map(([message]) => message)).toEqual(['Could not create the chart.']);
});

test('a dataset carries the question that found it, not text typed into the field afterwards', async () => {
  await findDataKeys();
  const model = stubFindDataModel([() => modelText()]);
  answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX]));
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
        content: 'inflation since 2000\n\nChosen dataset: bls/cpi-u\nBLS Consumer Price Index',
      },
    ]);
  expect(history.state?.findData).toBeUndefined();
});

test('leaving the page during a search cancels the request', async () => {
  let pendingSignal: AbortSignal | undefined;
  answerSearches(async (_request, signal) => {
    pendingSignal = signal;
    await untilAborted(signal);
    return discoverResponse([]);
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  await expect.poll(() => pendingSignal?.aborted).toBe(false);

  location.hash = '#/';
  await expect.element(studio.getByRole('heading', { level: 1, name: 'Charts' })).toBeVisible();
  await expect.poll(() => pendingSignal?.aborted).toBe(true);
});

test.each([
  'blocked',
  'denied',
] as const)('a new search clears a %s connection outcome', async (outcome) => {
  const popup = fakeOpenDataPopup();
  if (outcome === 'blocked') vi.stubGlobal('open', () => null);
  answerSearches((request) =>
    request.body &&
    typeof request.body === 'object' &&
    'queries' in request.body &&
    Array.isArray(request.body.queries) &&
    request.body.queries[0] === 'rent'
      ? signupRequiredResponse('https://tryopendata.ai/sign-up')
      : discoverResponse([CONSUMER_PRICE_INDEX]),
  );
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent');
  await studio.getByRole('button', { name: 'Sign up free', exact: true }).click();
  if (outcome === 'denied') await popup.reply({ error: 'access_denied' });
  const message =
    outcome === 'blocked' ? 'Allow popups, or connect in this tab.' : 'OpenData wasn’t connected.';
  await expect.element(searchStatus(studio).getByText(message, { exact: true })).toBeVisible();
  if (outcome === 'blocked')
    await expect
      .element(searchStatus(studio).getByRole('alert'))
      .toHaveTextContent(
        'OpenData didn’t finish connectingAllow popups, or connect in this tab.DetailsAllow popups or connect OpenData in this tab.Connect again',
      );
  else await expect.element(searchStatus(studio).getByRole('alert')).not.toBeInTheDocument();
  if (outcome === 'blocked')
    await expect
      .element(searchStatus(studio).getByRole('button', { name: 'Connect in this tab' }))
      .toBeVisible();
  await search(studio, 'inflation');
  await expect
    .element(searchStatus(studio))
    .toHaveTextContent(
      '1 dataset found. The bar shows the years each one covers, from 1980 to today.',
    );
  await expect
    .element(datasetRow(studio, 0))
    .toHaveTextContent(
      'BLS Consumer Price IndexNo periodBureau of Labor Statistics · 3,000 rowsHow much more or less things cost each month than they did in 1982 to 1984.',
    );
});

test('an unexpected authenticated search failure logs only its error class', async () => {
  await findDataKeys({ model: false });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  answerSearches(() => {
    const response = discoverResponse([CONSUMER_PRICE_INDEX]);
    response.headers.get = () => {
      throw new RangeError('private response diagnostic');
    };
    return response;
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  await expect
    .element(searchStatus(studio))
    .toHaveTextContent(
      'Couldn’t reach OpenDataCheck your connection and search again.Search againUse your own data',
    );
  expect(log.mock.calls).toEqual([['OpenData search failed.', { errorClass: 'RangeError' }]]);
});
