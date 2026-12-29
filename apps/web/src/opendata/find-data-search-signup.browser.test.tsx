/** Exercises Sign up free from Find public data: connecting at the cap, same-tab returns, denial and connection outcomes. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { forgetOpenDataKey, getOpenDataKey } from '../assistant/keys/vault';
import { FIND_REQUEST, OD_KEY } from '../test/find-data';
import {
  CONSUMER_PRICE_INDEX,
  discoverResponse,
  FAIR_MARKET_RENTS,
  searchedQuery,
  signupRequiredResponse,
  stubOpenData,
} from '../test/opendata';
import {
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
} from '../test/opendata-connect';
import { renderStudio } from '../test/studio';
import { CONNECT_RESUME } from './connect-names';
import { SEARCH_SENT_COPY, SIGNUP_REQUIRED_TITLE } from './copy';
import {
  answerBatchSearches,
  DISCOVER,
  datasetNames,
  datasetRow,
  results,
  SEARCH_BOX,
  search,
  searchStatus,
} from './find-data-search.test-support';

function hexMuted() {
  const probe = document.createElement('span');
  probe.style.color = 'var(--muted)';
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

test('Sign up free connects at the cap and reruns the last search with its key, keeping earlier rows', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  const popup = fakeOpenDataPopup();
  const exchange = Promise.withResolvers<Response>();
  const network = stubOpenData({
    [DISCOVER]: (request) =>
      request.headers.authorization
        ? discoverResponse([FAIR_MARKET_RENTS])
        : searchedQuery(request) === 'inflation'
          ? discoverResponse([CONSUMER_PRICE_INDEX])
          : signupRequiredResponse('https://tryopendata.ai/sign-up'),
    '/v1/auth/app-keys': () => exchange.promise,
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  expect(await datasetNames(studio)).toEqual(['BLS Consumer Price Index']);
  await search(studio, 'rent by state');
  await studio.getByRole('button', { name: 'Sign up free', exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'Finish connecting in the OpenData window. If you closed it, open it again or paste a key.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await popup.reply();
  expect(await datasetNames(studio)).toEqual(['BLS Consumer Price Index']);
  exchange.resolve(connectedResponse());
  await expect
    .element(results(studio).getByRole('option', { name: new RegExp(FAIR_MARKET_RENTS.name) }))
    .toBeVisible();
  expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name]);
  await expect
    .element(studio.getByText(SIGNUP_REQUIRED_TITLE, { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByText(SEARCH_SENT_COPY, { exact: true })).not.toBeInTheDocument();
  expect(network.requests.filter(({ path }) => path === DISCOVER)).toEqual([
    {
      method: 'POST',
      path: DISCOVER,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: { queries: ['inflation'], limit_per_query: 10 },
    },
    {
      method: 'POST',
      path: DISCOVER,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: { queries: ['rent by state'], limit_per_query: 10 },
    },
    {
      method: 'POST',
      path: DISCOVER,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${OD_KEY}`,
      },
      body: { queries: ['rent by state'], limit_per_query: 10 },
    },
  ]);
});

test.each([true, false])(
  'finishes a same-tab search return once and clears saved state (approved: %s)',
  async (approved) => {
    await forgetOpenDataKey();
    onTestFinished(forgetOpenDataKey);
    const network = stubOpenData({
      [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]),
      '/v1/auth/app-keys': connectedResponse,
    });
    savedOpenDataReturn(
      undefined,
      approved
        ? { code: 'returned-code', state: 'saved-state' }
        : { error: 'access_denied', state: 'saved-state' },
    );
    const studio = await renderStudio({ hash: '#/new/find?q=rent%20by%20state' });
    await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue('rent by state');
    if (approved) expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name]);
    else {
      await expect
        .element(studio.getByText('OpenData wasn’t connected.', { exact: true }))
        .toBeVisible();
      await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
    }
    expect(Object.fromEntries(Object.entries(sessionStorage))).toEqual({});
    expect(network.requests.map(({ path, headers }) => ({ path, headers }))).toEqual(
      approved
        ? [
            { path: '/v1/auth/app-keys', headers: { 'content-type': 'application/json' } },
            {
              path: DISCOVER,
              headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${OD_KEY}`,
              },
            },
          ]
        : [],
    );
  },
);

test.each([
  ['malformed JSON', '{', 'The saved OpenData request could not be read. Start again.'],
  [
    'invalid summary',
    JSON.stringify({
      surface: 'chart',
      chartId: 'saved-chart',
      request: {
        ...FIND_REQUEST,
        summary: {
          ...FIND_REQUEST.summary,
          columns: [{ name: 'State', type: 'VARCHAR', sampleValues: null }],
        },
      },
    }),
    'The saved OpenData request could not be read. Start again.',
  ],
])(
  'keeps the exchanged key despite an unreadable saved request %s',
  async (_name, saved, message) => {
    await forgetOpenDataKey();
    onTestFinished(forgetOpenDataKey);
    const network = stubOpenData({ '/v1/auth/app-keys': connectedResponse });
    savedOpenDataReturn();
    sessionStorage.setItem(CONNECT_RESUME, saved);
    const studio = await renderStudio({ hash: '#/new/find' });
    const notice = studio.getByRole('status', { name: 'Search status' }).getByRole('alert');
    await notice.getByRole('button', { name: 'Details', exact: true }).click();
    await expect.element(notice.getByText(message, { exact: true })).toBeVisible();
    expect(network.requests.map(({ path, body }) => ({ path, body }))).toEqual([
      { path: '/v1/auth/app-keys', body: { code: 'returned-code', code_verifier: 'a'.repeat(43) } },
    ]);
    expect(await getOpenDataKey()).toEqual({
      key: OD_KEY,
      label: `••••${OD_KEY.slice(-4)}`,
      remembered: true,
      email: 'author@example.com',
    });
    expect(Object.entries(sessionStorage)).toEqual([]);
  },
);

test('denial from Sign up free is a muted outcome and keeps the rows', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  const popup = fakeOpenDataPopup();
  stubOpenData({
    [DISCOVER]: (request) =>
      searchedQuery(request) === 'inflation'
        ? discoverResponse([CONSUMER_PRICE_INDEX])
        : signupRequiredResponse('https://tryopendata.ai/sign-up'),
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  expect(await datasetNames(studio)).toEqual([CONSUMER_PRICE_INDEX.name]);
  await search(studio, 'rent');
  await studio.getByRole('button', { name: 'Sign up free', exact: true }).click();
  await popup.reply({ error: 'access_denied' });
  const outcome = studio.getByText('OpenData wasn’t connected.', { exact: true });
  await expect.element(outcome).toBeVisible();
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  expect(getComputedStyle(outcome.element()).color).toBe(hexMuted());
  expect(await datasetNames(studio)).toEqual([CONSUMER_PRICE_INDEX.name]);
});

test.each(['blocked', 'denied'] as const)(
  'a new search clears a %s connection outcome',
  async (outcome) => {
    const popup = fakeOpenDataPopup();
    if (outcome === 'blocked') vi.stubGlobal('open', () => null);
    answerBatchSearches((request) =>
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
      outcome === 'blocked'
        ? 'Allow popups, or connect in this tab.'
        : 'OpenData wasn’t connected.';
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
  },
);

test('a damaged saved question falls back to the search in the address', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  const { requests } = stubOpenData({
    [DISCOVER]: () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  savedOpenDataReturn();
  sessionStorage.setItem(CONNECT_RESUME, '{');
  const studio = await renderStudio({ hash: '#/new/find?q=rent%20by%20state' });
  await searchStatus(studio).getByRole('button', { name: 'Details' }).click();
  await expect
    .element(
      studio.getByText('The saved OpenData request could not be read. Start again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue('rent by state');
  expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name]);
  expect(requests.map(({ headers, body }) => [headers.authorization, body])).toEqual([
    [undefined, { code: 'returned-code', code_verifier: 'a'.repeat(43) }],
    [`Bearer ${OD_KEY}`, { queries: ['rent by state'], limit_per_query: 10 }],
  ]);
});
