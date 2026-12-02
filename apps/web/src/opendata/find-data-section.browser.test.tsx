/** The "Find public data" section on the new-chart screen, driven through the real app with only OpenData's network faked. */

import { expect, onTestFinished, test } from 'vitest';
import { forgetOpenDataKey, keepOpenDataKey } from '../assistant/keys/vault';
import { paste } from '../test/clipboard';
import { expectCell } from '../test/grid';
import {
  CONSUMER_PRICE_INDEX,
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
import { renderStudio } from '../test/studio';
import {
  EXAMPLE_SEARCHES,
  LAST_FREE_SEARCH_COPY,
  NO_MATCH_COPY,
  OPENDATA_EXPIRED_COPY,
  REQUEST_DATASET_URL,
  SEARCH_SENT_COPY,
  SIGNUP_REQUIRED_BODY,
  SIGNUP_REQUIRED_TITLE,
  TOO_LARGE_COPY,
  UNREACHABLE_COPY,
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
  return studio.getByRole('list', { name: 'Search results', exact: true });
}

/** The names of the cards shown, in order. */
async function cardNames(studio: Studio): Promise<string[]> {
  await expect.element(results(studio)).toBeVisible();
  return results(studio)
    .getByRole('heading')
    .elements()
    .map((heading) => heading.textContent ?? '');
}

test('the page is headed "New chart" and says the search is sent to OpenData, with the field unfocused', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await expect.element(studio.getByRole('heading', { level: 1, name: 'New chart' })).toBeVisible();
  await expect
    .element(studio.getByRole('heading', { name: 'Find public data', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText(SEARCH_SENT_COPY, { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).not.toHaveFocus();
});

test('a search shows the first three of four datasets as cards that say what each one is', async () => {
  const { requests } = answerSearches(() =>
    discoverResponse([
      FAIR_MARKET_RENTS,
      CONSUMER_PRICE_INDEX,
      MEDIAN_HOUSEHOLD_INCOME,
      STATE_UNEMPLOYMENT,
    ]),
  );
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'rent by state');

  expect(await cardNames(studio)).toEqual([
    'HUD Fair Market Rents',
    'BLS Consumer Price Index',
    'Census Median Household Income',
  ]);

  const [rents, cpi] = [0, 1].map((index) => results(studio).getByRole('listitem').nth(index));
  for (const line of [
    'U.S. Department of Housing and Urban Development',
    `203,795 rows · ${TOO_LARGE_COPY} · 2005–2025 · Updated Oct 1, 2025`,
    'The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.',
    'Limitation: Estimates for small counties are based on the nearest metro area.',
  ]) {
    await expect.element(rents.getByText(line, { exact: true })).toBeVisible();
  }
  expect(rents.getByText('Rents are set once a year.').elements()).toEqual([]);
  await expect
    .element(rents.getByRole('link', { name: 'View on OpenData', exact: true }))
    .toHaveAttribute('href', 'https://tryopendata.ai/datasets/hud/fair-market-rents');
  const link = rents.getByRole('link', { name: 'View on OpenData', exact: true });
  await expect.element(link).toHaveAttribute('target', '_blank');
  await expect.element(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  await expect
    .element(rents.getByRole('button', { name: 'Build a chart with the assistant', exact: true }))
    .toBeVisible();

  await expect.element(cpi.getByText('3,000 rows', { exact: true })).toBeVisible();
  expect(cpi.getByText(TOO_LARGE_COPY, { exact: false }).elements()).toEqual([]);

  expect(requests).toEqual([
    {
      method: 'POST',
      path: DISCOVER,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: { queries: ['rent by state'], limit_per_query: 3 },
    },
  ]);
});

test('the last free search is announced when one is left', async () => {
  answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX], { remaining: 1 }));
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'inflation');
  await expect.element(studio.getByText(LAST_FREE_SEARCH_COPY, { exact: true })).toBeVisible();
});

test('two free searches left is not announced', async () => {
  answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX], { remaining: 2 }));
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'inflation');
  expect(await cardNames(studio)).toEqual(['BLS Consumer Price Index']);
  await expect.element(studio.getByText(LAST_FREE_SEARCH_COPY)).not.toBeInTheDocument();
});

test('running out of free searches asks for sign-up and keeps the earlier results', async () => {
  const signupUrl = 'https://tryopendata.ai/sign-up?from=openstudio';
  let calls = 0;
  answerSearches(() => {
    calls += 1;
    return calls === 1
      ? discoverResponse([CONSUMER_PRICE_INDEX], { remaining: 3 })
      : signupRequiredResponse(signupUrl);
  });
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'inflation');
  expect(await cardNames(studio)).toEqual(['BLS Consumer Price Index']);

  await search(studio, 'rent by state');
  await expect.element(studio.getByText(SIGNUP_REQUIRED_TITLE, { exact: true })).toBeVisible();
  await expect.element(studio.getByText(SIGNUP_REQUIRED_BODY, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Sign up free', exact: true }))
    .toHaveAttribute('href', signupUrl);
  expect(await cardNames(studio)).toEqual(['BLS Consumer Price Index']);
});

test('a search with no matches says so and links to the dataset request page', async () => {
  answerSearches(() => discoverResponse([]));
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'municipal bond defaults');
  await expect.element(studio.getByText(NO_MATCH_COPY, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Request this dataset', exact: true }))
    .toHaveAttribute('href', REQUEST_DATASET_URL);
});

test('when OpenData cannot be reached the page says so and a pasted table still makes a chart', async () => {
  answerSearches(() => {
    throw new TypeError('Failed to fetch');
  });
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'rent by state');
  await expect.element(studio.getByText(UNREACHABLE_COPY, { exact: true })).toBeVisible();

  await paste(document.body, TABLE);
  await expectCell(studio, 'country', 1, 'Japan');
  await expectCell(studio, 'value', 2, '75.8');
});

test('an example search fills the field with its text and searches for it', async () => {
  const { requests } = answerSearches(() => discoverResponse([MEDIAN_HOUSEHOLD_INCOME]));
  const studio = await renderStudio({ hash: '#/new' });
  const example = EXAMPLE_SEARCHES[1];
  await studio.getByRole('button', { name: example, exact: true }).click();
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).toHaveValue(example);
  expect(await cardNames(studio)).toEqual(['Census Median Household Income']);
  expect(requests.map(searchedQuery)).toEqual([example]);
});

test('a stored OpenData key is sent as a bearer token and the free-search caption goes away', async () => {
  const key = `od_live_${'a1B2c3D4'.repeat(4)}`;
  await keepOpenDataKey(key, { remember: false });
  onTestFinished(() => forgetOpenDataKey());
  const { requests } = answerSearches(() => discoverResponse([CONSUMER_PRICE_INDEX]));
  const studio = await renderStudio({ hash: '#/new' });
  await expect.element(studio.getByText(SEARCH_SENT_COPY)).not.toBeInTheDocument();

  await search(studio, 'inflation');
  expect(await cardNames(studio)).toEqual(['BLS Consumer Price Index']);
  expect(requests.map((request: OpenDataRequest) => request.headers.authorization)).toEqual([
    `Bearer ${key}`,
  ]);
});

test('a stored key OpenData rejects is forgotten, said to have expired, and not sent again', async () => {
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
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'inflation');
  await expect
    .element(studio.getByRole('status', { name: 'Search status' }))
    .toHaveTextContent(OPENDATA_EXPIRED_COPY);
  await expect.element(studio.getByText(SEARCH_SENT_COPY, { exact: true })).toBeVisible();
  expect(requests.length).toBe(1);

  await search(studio, 'inflation');
  expect(await cardNames(studio)).toEqual(['BLS Consumer Price Index']);
  expect(requests.map((request: OpenDataRequest) => request.headers.authorization)).toEqual([
    `Bearer ${key}`,
    undefined,
  ]);
});

test('a table pasted on the page creates a chart while the search field is present but unfocused', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await expect.element(studio.getByRole('textbox', SEARCH_BOX)).not.toHaveFocus();
  await paste(document.body, TABLE);
  await expectCell(studio, 'country', 1, 'Japan');
  await expectCell(studio, 'value', 2, '75.8');
  expect(location.hash).toMatch(/\/data$/);
});

test('a table pasted into the search field creates a chart instead of filling the field', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', SEARCH_BOX);
  await field.click();
  await paste(await field.findElement(), TABLE);
  await expectCell(studio, 'country', 1, 'Japan');
  await expectCell(studio, 'value', 2, '75.8');
});

test('plain text pasted into the search field fills it and starts no chart', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  const field = studio.getByRole('textbox', SEARCH_BOX);
  await field.click();
  await paste(await field.findElement(), 'rent by state');
  await expect.element(field).toHaveValue('rent by state');
  expect(location.hash).toBe('#/new');
});

test('Search is disabled for empty and whitespace-only text', async () => {
  const studio = await renderStudio({ hash: '#/new' });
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
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'rent by state');
  await search(studio, 'household income');
  expect(await cardNames(studio)).toEqual(['Census Median Household Income']);
  await expect.poll(() => firstSignal?.aborted).toBe(true);

  slowFirst.resolve();
  expect(await cardNames(studio)).toEqual(['Census Median Household Income']);
});

test('building a chart from a card opens an empty table named for the dataset and carries the question to the editor', async () => {
  answerSearches(() => discoverResponse([FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX]));
  const studio = await renderStudio({ hash: '#/new' });
  await search(studio, 'rent by state');
  await expect.element(results(studio)).toBeVisible();
  await results(studio)
    .getByRole('listitem')
    .nth(0)
    .getByRole('button', { name: 'Build a chart with the assistant', exact: true })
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
  await expect
    .poll(() => history.state?.findData)
    .toEqual({
      question: 'rent by state',
      dataset: 'hud/fair-market-rents',
      summary: {
        ref: 'hud/fair-market-rents',
        provider: 'hud',
        slug: 'fair-market-rents',
        name: 'HUD Fair Market Rents',
        descriptionLayman:
          'The rent HUD estimates a typical apartment costs in each county and metro area, by bedroom count.',
        rows: 203_795,
        agency: 'U.S. Department of Housing and Urban Development',
        period: '2005–2025',
        lastUpdated: '2025-10-01T14:30:00Z',
        limitations: [
          'Estimates for small counties are based on the nearest metro area.',
          'Rents are set once a year.',
        ],
        columns: [],
        views: [],
        pageUrl: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
      },
    });
});
