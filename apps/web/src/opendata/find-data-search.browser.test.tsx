/** The "Find public data" page, driven through the real app with only OpenData's network faked. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { forgetOpenDataKey, getOpenDataKey, keepOpenDataKey } from '../assistant/keys/vault';
import { paste } from '../test/clipboard';
import {
  FIND_REQUEST,
  findDataKeys,
  modelText,
  OD_KEY,
  stubFindDataModel,
} from '../test/find-data';
import { expectCell } from '../test/grid';
import {
  CONSUMER_PRICE_INDEX,
  type DatasetJson,
  discoverResponse,
  FAIR_MARKET_RENTS,
  MEDIAN_HOUSEHOLD_INCOME,
  type OpenDataRequest,
  type OpenDataResponder,
  STATE_UNEMPLOYMENT,
  searchedQuery,
  signupRequiredResponse,
  stubOpenData,
  untilAborted,
} from '../test/opendata';
import {
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
} from '../test/opendata-connect';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { CONNECT_RESUME } from './connect-names';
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

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const DISCOVER = '/v1/discover/batch';
const SEARCH_BOX = { name: 'Search public data', exact: true } as const;
const TABLE = 'country\tvalue\nJapan\t84.7\nBrazil\t75.8';

/** Fakes OpenData with one answer for every search. */
function answerSearches(responder: OpenDataResponder) {
  return stubOpenData({ [DISCOVER]: responder });
}

/** Types `text` into the search field and presses Search. */
async function search(studio: Studio, text: string) {
  await studio.getByRole('textbox', SEARCH_BOX).fill(text);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
}

function results(studio: Studio) {
  return studio.getByRole('listbox', { name: 'Search results', exact: true });
}

/** The names of the rows shown, in order. */
async function datasetNames(studio: Studio): Promise<string[]> {
  await expect.element(results(studio).getByRole('option').first()).toBeVisible();
  return results(studio)
    .getByRole('option')
    .elements()
    .map(
      (option) =>
        [FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX, MEDIAN_HOUSEHOLD_INCOME, STATE_UNEMPLOYMENT].find(
          (dataset) => option.textContent?.startsWith(dataset.name),
        )?.name ?? '',
    );
}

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

test('an example search fills the field with its text and searches for it', async () => {
  const { requests } = answerSearches(() => discoverResponse([MEDIAN_HOUSEHOLD_INCOME]));
  const studio = await renderStudio({ hash: '#/new/find' });
  const example = EXAMPLE_SEARCHES[1];
  await studio.getByRole('button', { name: example, exact: true }).click();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(example);
  expect(await datasetNames(studio)).toEqual(['Census Median Household Income']);
  expect(requests.map(searchedQuery)).toEqual([example]);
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
    .element(studio.getByRole('status', { name: 'Search status' }))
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
  await expect.element(status.getByText('Waiting for OpenData', { exact: true })).toBeVisible();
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

test.each([
  400, 429,
])('A refused search shows OpenData’s detail under Details, not in the title (%s)', async (code) => {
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
});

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
  await expect.element(status.getByText('Waiting for OpenData', { exact: true })).toBeVisible();
  await status.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect
    .element(status.getByText('Waiting for OpenData', { exact: true }))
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
        content: 'rent by state\n\nChosen dataset: hud/fair-market-rents\nHUD Fair Market Rents',
      },
    ]);
  expect(history.state?.findData).toBeUndefined();
});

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
  await expect.element(studio.getByText('Waiting for OpenData', { exact: true })).toBeVisible();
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

test.each([
  true,
  false,
])('finishes a same-tab search return once and clears saved state (approved: %s)', async (approved) => {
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
});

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
])('keeps the exchanged key despite an unreadable saved request %s', async (_name, saved, message) => {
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
});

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
function hexMuted() {
  const probe = document.createElement('span');
  probe.style.color = 'var(--muted)';
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

const BUILD = { name: 'Use this dataset', exact: true } as const;

/** A dataset with only the fields OpenData always sends. */
const BARE_DATASET: DatasetJson = {
  provider: 'fred',
  slug: 'gdp',
  name: 'Gross Domestic Product',
};

function answerBatchSearches(responder: OpenDataResponder) {
  return stubOpenData({ '/v1/discover/batch': responder });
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
      'Gross Domestic ProductFREDView on OpenDataQuarterly output of the US economy.Use this datasetOpens a new chart with the assistant. Nothing is sent to a model until you send it.',
    );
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
        content: 'inflation since 2000\n\nChosen dataset: bls/cpi-u\nBLS Consumer Price Index',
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
  await expect.element(studio.getByRole('heading', { level: 1, name: 'Charts' })).toBeVisible();
  await expect.poll(() => pendingSignal?.aborted).toBe(true);
});

test.each([
  'blocked',
  'denied',
] as const)('a new search clears a %s connection outcome', async (outcome) => {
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
  answerBatchSearches(() => {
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
