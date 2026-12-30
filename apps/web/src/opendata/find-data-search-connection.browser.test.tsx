/** Exercises Find public data when OpenData cannot be reached or rejects a key: stored keys, Reconnect, Connect again and failure details. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { forgetOpenDataKey, keepOpenDataKey } from '../assistant/keys/vault';
import { paste } from '../test/clipboard';
import { findDataKeys, OD_KEY } from '../test/find-data';
import { expectCell } from '../test/grid';
import { OPENDATA_ORIGIN } from '../test/network/opendata';
import {
  CONSUMER_PRICE_INDEX,
  discoverResponse,
  FAIR_MARKET_RENTS,
  MEDIAN_HOUSEHOLD_INCOME,
  type OpenDataRequest,
  STATE_UNEMPLOYMENT,
  searchedQuery,
  signupRequiredResponse,
  stubOpenData,
} from '../test/opendata';
import { connectedResponse, fakeOpenDataPopup } from '../test/opendata-connect';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { SEARCH_SENT_COPY } from './copy';
import {
  answerBatchSearches,
  answerSearches,
  BUILD,
  DISCOVER,
  datasetNames,
  SEARCH_BOX,
  search,
  searchStatus,
  TABLE,
} from './find-data-search.test-support';

test('when OpenData cannot be reached the page says so and a pasted table still makes a chart', async () => {
  answerSearches(() => {
    throw new TypeError('Failed to fetch');
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'rent by state');
  const notice = studio.getByRole('status', { name: 'Search status' }).getByRole('alert');
  await expect
    .element(notice)
    .toHaveTextContent(
      'Couldn’t reach OpenDataCheck your connection and search again.Search againUse your own data',
    );

  await paste(document.body, TABLE);
  await expectCell(studio, 'country', 1, 'Japan');
  await expectCell(studio, 'value', 2, '75.8');
});

test('a stored OpenData key is sent as a bearer token and the free-search caption goes away', async () => {
  const key = `od_live_${'a1B2c3D4'.repeat(4)}`;
  await keepOpenDataKey(key, { remember: false });
  onTestFinished(() => forgetOpenDataKey());
  const { requests } = answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX]));
  const studio = await renderStudio({ hash: '#/new/find' });
  await expect.element(studio.getByText(SEARCH_SENT_COPY)).not.toBeInTheDocument();

  await search(studio, 'inflation');
  expect(await datasetNames(studio)).toEqual(['BLS Consumer Price Index']);
  expect(requests.map((request: OpenDataRequest) => request.headers.authorization)).toEqual([
    `Bearer ${key}`,
  ]);
});

test('a stored key OpenData rejects is forgotten and not sent again', async () => {
  const key = `od_live_${'a1B2c3D4'.repeat(4)}`;
  await keepOpenDataKey(key, { remember: false });
  onTestFinished(() => forgetOpenDataKey());
  let calls = 0;
  const { requests } = answerSearches(() => {
    calls += 1;
    return calls === 1
      ? Response.json({ detail: 'This API key has expired.' }, { status: 401 })
      : discoverResponse([CONSUMER_PRICE_INDEX]);
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  await expect
    .element(searchStatus(studio).getByRole('status'))
    .toHaveTextContent(
      'OpenData didn’t accept your connectionReconnect OpenData to keep searching.Reconnect OpenData',
    );
  await expect.element(studio.getByText(SEARCH_SENT_COPY, { exact: true })).toBeVisible();
  expect(requests.map((request) => request.headers.authorization)).toEqual([`Bearer ${key}`]);

  await search(studio, 'inflation');
  expect(await datasetNames(studio)).toEqual(['BLS Consumer Price Index']);
  expect(requests.map((request: OpenDataRequest) => request.headers.authorization)).toEqual([
    `Bearer ${key}`,
    undefined,
  ]);
});

test('A rejected stored key offers Reconnect, which reruns the search with the new key', async () => {
  const oldKey = `od_live_${'z9Y8x7W6'.repeat(4)}`;
  await keepOpenDataKey(oldKey, { remember: false });
  onTestFinished(forgetOpenDataKey);
  const popup = fakeOpenDataPopup();
  const network = stubOpenData({
    [DISCOVER]: (request) =>
      request.headers.authorization === `Bearer ${oldKey}`
        ? Response.json({ detail: 'Key revoked.' }, { status: 401 })
        : discoverResponse([
            FAIR_MARKET_RENTS,
            CONSUMER_PRICE_INDEX,
            MEDIAN_HOUSEHOLD_INCOME,
            STATE_UNEMPLOYMENT,
          ]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const status = studio.getByRole('status', { name: 'Search status' });
  const notice = status.getByRole('status');
  await expect
    .element(notice)
    .toHaveTextContent(
      'OpenData didn’t accept your connectionReconnect OpenData to keep searching.Reconnect OpenData',
    );
  await notice.getByRole('button', { name: 'Reconnect OpenData', exact: true }).click();
  await expect
    .element(
      status.getByText(
        'Finish connecting in the OpenData window. If you closed it, open it again or paste a key.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await popup.reply();
  expect(await datasetNames(studio)).toEqual([
    FAIR_MARKET_RENTS.name,
    CONSUMER_PRICE_INDEX.name,
    MEDIAN_HOUSEHOLD_INCOME.name,
    STATE_UNEMPLOYMENT.name,
  ]);
  await expect
    .element(status.getByText('OpenData didn’t accept your connection', { exact: true }))
    .not.toBeInTheDocument();
  expect(
    network.requests
      .filter(({ path }) => path === DISCOVER)
      .map(({ headers }) => headers.authorization),
  ).toEqual([`Bearer ${oldKey}`, `Bearer ${OD_KEY}`]);
});

test('Revisiting a question whose key was rejected searches again', async () => {
  await keepOpenDataKey(OD_KEY, { remember: false });
  onTestFinished(forgetOpenDataKey);
  let calls = 0;
  const { requests } = answerSearches(() => {
    calls += 1;
    return calls === 2
      ? Response.json({ detail: 'Key revoked.' }, { status: 401 })
      : discoverResponse(
          calls === 1 ? [CONSUMER_PRICE_INDEX] : [FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX],
        );
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  expect(await datasetNames(studio)).toEqual([CONSUMER_PRICE_INDEX.name]);
  await search(studio, 'rent');
  const status = studio.getByRole('status', { name: 'Search status' });
  await expect
    .element(status.getByText('OpenData didn’t accept your connection', { exact: true }))
    .toBeVisible();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { level: 1, name: 'New chart', exact: true }))
    .toBeVisible();
  location.hash = '#/new/find?q=rent';
  expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name, CONSUMER_PRICE_INDEX.name]);
  await expect
    .element(status.getByText('OpenData didn’t accept your connection', { exact: true }))
    .not.toBeInTheDocument();
  expect(
    requests.map(({ headers, body }) => ({ authorization: headers.authorization, body })),
  ).toEqual([
    { authorization: `Bearer ${OD_KEY}`, body: { queries: ['rent'], limit_per_query: 10 } },
    { authorization: `Bearer ${OD_KEY}`, body: { queries: ['rent'], limit_per_query: 10 } },
    { authorization: undefined, body: { queries: ['rent'], limit_per_query: 10 } },
  ]);
});

test('Couldn’t reach OpenData offers Search again, which searches again', async () => {
  let unreachable = true;
  const { requests } = answerSearches(() => {
    if (unreachable) throw new TypeError('Failed to fetch');
    return discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]);
  });
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const status = studio.getByRole('status', { name: 'Search status' });
  const notice = status.getByRole('alert');
  await expect
    .element(notice)
    .toHaveTextContent(
      'Couldn’t reach OpenDataCheck your connection and search again.Search againUse your own data',
    );
  await expect
    .element(notice.getByRole('link', { name: 'Use your own data', exact: true }))
    .toHaveAttribute('href', '#/new');
  // Retry the question that failed even if the author has started typing another one.
  await studio.getByRole('textbox', SEARCH_BOX).fill('unfinished question');
  unreachable = false;
  await notice.getByRole('button', { name: 'Search again', exact: true }).click();
  expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name, CONSUMER_PRICE_INDEX.name]);
  await expect.element(notice).not.toBeInTheDocument();
  expect(requests.map(searchedQuery)).toEqual(['rent', 'rent']);
});

test.each([400, 429])(
  'A refused search shows OpenData’s detail under Details, not in the title (%s)',
  async (code) => {
    const detail = 'Search service diagnostic: reduce query terms.';
    answerSearches(() => Response.json({ detail }, { status: code }));
    const studio = await renderStudio({ hash: '#/new/find?q=rent' });
    const notice = studio.getByRole('status', { name: 'Search status' }).getByRole('status');
    await expect
      .element(notice)
      .toHaveTextContent(
        `OpenData couldn’t run this search${code === 429 ? 'Wait a minute, then search again.' : 'Try shorter or different words.'}Details${detail}Search againUse your own data`,
      );
    await expect.element(notice.getByText(detail, { exact: true })).not.toBeVisible();
    await notice.getByRole('button', { name: 'Details', exact: true }).click();
    await expect.element(notice.getByText(detail, { exact: true })).toBeVisible();
  },
);

test('A failed connect offers Connect again', async () => {
  await forgetOpenDataKey();
  onTestFinished(forgetOpenDataKey);
  let failed = true;
  stubOpenData({
    [DISCOVER]: (request) =>
      request.headers.authorization
        ? discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX])
        : signupRequiredResponse('https://tryopendata.ai/sign-up'),
    '/v1/auth/app-keys': () =>
      failed
        ? Response.json({ detail: 'Invalid exchange code.' }, { status: 400 })
        : connectedResponse(),
  });
  let popup = fakeOpenDataPopup();
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const status = studio.getByRole('status', { name: 'Search status' });
  await status.getByRole('button', { name: 'Sign up free', exact: true }).click();
  await popup.reply();
  const notice = status.getByRole('alert');
  await expect
    .element(notice)
    .toHaveTextContent(
      'OpenData didn’t finish connectingTry connecting again.DetailsInvalid exchange code.Connect again',
    );
  await expect
    .element(notice.getByText('Invalid exchange code.', { exact: true }))
    .not.toBeVisible();
  await notice.getByRole('button', { name: 'Details', exact: true }).click();
  await expect.element(notice.getByText('Invalid exchange code.', { exact: true })).toBeVisible();
  failed = false;
  popup = fakeOpenDataPopup();
  await notice.getByRole('button', { name: 'Connect again', exact: true }).click();
  await popup.reply();
  expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name, CONSUMER_PRICE_INDEX.name]);
  await expect.element(notice).not.toBeInTheDocument();
});

test('Reconnect keeps its button after denied consent, a closed popup and Cancel, or a blocked popup', async () => {
  await keepOpenDataKey(OD_KEY, { remember: false });
  onTestFinished(forgetOpenDataKey);
  answerSearches(() => Response.json({ detail: 'Key revoked.' }, { status: 401 }));
  let popup = fakeOpenDataPopup();
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const status = studio.getByRole('status', { name: 'Search status' });
  const reconnect = status.getByRole('button', { name: 'Reconnect OpenData', exact: true });
  await reconnect.click();
  await popup.reply({ error: 'access_denied' });
  await expect
    .element(status.getByText('OpenData wasn’t connected.', { exact: true }))
    .toBeVisible();
  await expect.element(reconnect).toBeEnabled();
  popup = fakeOpenDataPopup();
  await reconnect.click();
  await popup.address;
  popup.close();
  // COOP can report a closed popup during consent, so only Cancel ends the wait.
  await expect
    .element(
      status.getByText(
        'Finish connecting in the OpenData window. If you closed it, open it again or paste a key.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await status.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect
    .element(
      status.getByText(
        'Finish connecting in the OpenData window. If you closed it, open it again or paste a key.',
        { exact: true },
      ),
    )
    .not.toBeInTheDocument();
  await expect.element(reconnect).toBeEnabled();
  await expect.element(status.getByRole('alert')).not.toBeInTheDocument();
  vi.stubGlobal('open', () => null);
  await reconnect.click();
  await expect
    .element(status.getByRole('button', { name: 'Connect in this tab', exact: true }))
    .toBeVisible();
  await expect
    .element(
      status.getByRole('alert').getByText('OpenData didn’t finish connecting', { exact: true }),
    )
    .toBeVisible();
  await expect.element(reconnect).toBeEnabled();
});

test('a refused search shows OpenData’s reason, and a server failure the unreachable sentence', async () => {
  let calls = 0;
  answerBatchSearches(() => {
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

test('a dataset whose chart cannot be saved says why beside the results and can be pressed again', async () => {
  answerBatchSearches(() => discoverResponse([CONSUMER_PRICE_INDEX]));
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

test('an unexpected authenticated search failure logs only its error class', async () => {
  await findDataKeys({ model: false });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  // No server can send a response whose headers throw when read, and MSW reads a mocked
  // response's headers before the app does, so this fake replaces `fetch` for OpenData's
  // discover call alone. It stands for a programming error inside the client.
  const send = globalThis.fetch;
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (new Request(input, init).url !== `${OPENDATA_ORIGIN}${DISCOVER}`) return send(input, init);
    const response = discoverResponse([CONSUMER_PRICE_INDEX]);
    response.headers.get = () => {
      throw new RangeError('private response diagnostic');
    };
    return response;
  });
  onTestFinished(() => fetch.mockRestore());
  const studio = await renderStudio({ hash: '#/new/find' });
  await search(studio, 'inflation');
  await expect
    .element(searchStatus(studio))
    .toHaveTextContent(
      'Couldn’t reach OpenDataCheck your connection and search again.Search againUse your own data',
    );
  expect(log.mock.calls).toEqual([['OpenData search failed.', { errorClass: 'RangeError' }]]);
});

test('pasting a key while waiting ends the popup and retries only the original search', async () => {
  await findDataKeys({ openData: false, model: false });
  const popup = fakeOpenDataPopup();
  const { requests } = answerSearches((request) =>
    request.headers.authorization
      ? discoverResponse([FAIR_MARKET_RENTS])
      : signupRequiredResponse('https://tryopendata.ai/sign-up'),
  );
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const status = searchStatus(studio);
  await status.getByRole('button', { name: 'Sign up free' }).click();
  await popup.address;
  await status.getByRole('button', { name: 'Paste a key instead' }).click();
  await expect.poll(popup.isClosed).toBe(true);
  await popup.reply();
  await status.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await status.getByRole('button', { name: 'Use this key' }).click();
  expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name]);
  expect(requests.map(({ headers, body }) => [headers.authorization, body])).toEqual([
    [undefined, { queries: ['rent'], limit_per_query: 10 }],
    [`Bearer ${OD_KEY}`, { queries: ['rent'], limit_per_query: 10 }],
  ]);
});

test('a free search limit offers a pasted key before opening a popup', async () => {
  await findDataKeys({ openData: false, model: false });
  const { requests } = answerSearches((request) =>
    request.headers.authorization
      ? discoverResponse([FAIR_MARKET_RENTS])
      : signupRequiredResponse('https://tryopendata.ai/sign-up'),
  );
  const studio = await renderStudio({ hash: '#/new/find?q=rent' });
  const status = searchStatus(studio);
  await expect.element(status.getByRole('button', { name: 'Sign up free' })).toBeEnabled();
  await status.getByRole('button', { name: 'Paste a key instead' }).click();
  await status.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await status.getByRole('button', { name: 'Use this key' }).click();
  expect(await datasetNames(studio)).toEqual([FAIR_MARKET_RENTS.name]);
  expect(requests.map(({ headers, body }) => [headers.authorization, body])).toEqual([
    [undefined, { queries: ['rent'], limit_per_query: 10 }],
    [`Bearer ${OD_KEY}`, { queries: ['rent'], limit_per_query: 10 }],
  ]);
});
