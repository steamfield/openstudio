/** Setup, compact readiness and author-controlled data requests through the real app. */
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { forgetProvider, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { paste } from '../test/clipboard';
import {
  buildFindDataChart,
  FIND_REQUEST,
  findDataKeys,
  MODEL_BASE,
  modelText,
  modelTools,
  OD_KEY,
  proposalAnswers,
  QUESTION,
  RESULT,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { connectedResponse, fakeOpenDataPopup } from '../test/opendata-connect';
import { renderStudio } from '../test/studio';
import { DESCRIBE_DATA_COPY, findDataPrivacyCopy } from './assistant-copy';
import { keepKey, keepOpenDataKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
const columns = [
  { name: 'Year', type: 'integer' },
  { name: 'State', type: 'varchar' },
  { name: 'Rent', type: 'double' },
  { name: 'Bedrooms', type: 'integer' },
  { name: 'County', type: 'text' },
];
function network() {
  return stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([
        {
          ...FAIR_MARKET_RENTS,
          temporal_granularity: 'annual',
          geographic_scope: 'State',
          columns,
        },
      ]),
  });
}
it('announces the whole setup sequence and keeps the completed OpenData action on its row', async () => {
  await findDataKeys({ openData: false, model: false });
  stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  await expect.element(steps).toBeVisible();
  expect(
    steps
      .getByRole('heading')
      .elements()
      .map((heading) => heading.textContent),
  ).toEqual(['OpenData, current step, ', 'Model, not started, ']);
  await expect
    .element(steps)
    .toMatchTextContent(
      /^1OpenData, current step, A free OpenData account finds and queries public datasets\.Connect OpenDataPaste a key insteadPaste an OpenData keyOpenData keyGet a keyRemember on this deviceOff, the key is gone when this tab closes\. On, it stays in this browser, encrypted, until you forget it\.Use this key2Model, not started,$/,
    );
  await expect
    .element(steps.getByRole('link', { name: /Sign up for OpenData/ }))
    .not.toBeInTheDocument();
  await steps.getByRole('button', { name: 'Paste a key instead' }).click();
  await steps.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await steps.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(steps.getByRole('heading', { name: 'OpenData , done,', exact: true }))
    .toBeVisible();
  await expect
    .element(steps.getByRole('listitem').first())
    .toMatchTextContent(/^OpenData, done, ConnectedDisconnect$/);
  await expect
    .element(steps.getByRole('listitem').nth(1))
    .toMatchTextContent(
      /^2Model, current step, Spend limitUSDKey expiresIn 30 days In 1 daysIn 7 daysIn 30 daysIn 90 daysIn 180 daysIn 365 daysSign in with OpenRouterOpenRouter opens in a new window and makes a key with this limit and expiry\. You can change both there\.Remember on this deviceOff, the key is gone when this tab closes\. On, it stays in this browser, encrypted, until you forget it\.Already have an OpenRouter, OpenAI, Anthropic or Gemini key, or a model running on this computer\?Paste a keyUse an endpoint$/,
    );
  await expect
    .element(steps.getByRole('button', { name: 'Disconnect', exact: true }))
    .toBeEnabled();
});
it('replaces setup with a control-height ready line and disconnects from the header without losing the request', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const ready = panel.getByRole('region', {
    name: 'OpenData and Custom endpoint connected',
    exact: true,
  });
  await expect.element(ready).toHaveTextContent('OpenData and Custom endpoint connected');
  expect(ready.element().getBoundingClientRect().height).toBe(28);
  await expect
    .element(
      panel.getByRole('status').filter({ hasText: 'OpenData and Custom endpoint connected' }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Disconnect', exact: true }))
    .not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: 'Connect OpenData' })).toBeVisible();
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  await panel.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
});
it('teaches the table request and fills and focuses an example without sending it', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  const describe = studio.getByRole('region', { name: 'Data request', exact: true });
  await expect.element(describe.getByRole('heading')).toHaveTextContent('Data request');
  await expect.element(describe.getByText(DESCRIBE_DATA_COPY, { exact: true })).toBeVisible();
  await expect.element(describe.getByText(FAIR_MARKET_RENTS.name, { exact: true })).toBeVisible();
  await expect
    .element(
      describe.getByText(
        'U.S. Department of Housing and Urban Development · 2005–2025 · annual · State · 203,795 rows',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .poll(() =>
      describe
        .getByRole('list', { name: 'Dataset columns' })
        .getByRole('listitem')
        .elements()
        .map((chip) => chip.textContent),
    )
    .toEqual(['Year', 'State', 'Rent', 'Bedrooms', '+1 more']);
  await expect
    .poll(() =>
      describe
        .getByRole('list', { name: 'Example requests' })
        .getByRole('button')
        .elements()
        .map((button) => button.textContent),
    )
    .toEqual([
      'Rent each year from 2005 to 2025',
      'Rent by State in 2025',
      'Change in Rent from 2005 to 2025 for each State',
    ]);
  await expect
    .element(describe.getByRole('link', { name: 'View on OpenData', exact: true }))
    .toHaveAttribute('href', FIND_REQUEST.summary.pageUrl);
  await expect
    .element(describe.getByText(findDataPrivacyCopy('Custom endpoint'), { exact: true }))
    .toBeVisible();
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  const request = composer.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await expect.element(request).toHaveAttribute('placeholder', 'Describe the data you need');
  await expect
    .element(composer.getByText(`Dataset: ${FAIR_MARKET_RENTS.name}`, { exact: true }))
    .not.toBeInTheDocument();
  const example = 'Rent by State in 2025';
  await describe.getByRole('button', { name: example, exact: true }).click();
  await expect.element(request).toHaveValue(example);
  await expect.element(request).toHaveFocus();
  const progress = studio.getByRole('log', { name: 'Find data progress' });
  await expect.element(progress).toBeInTheDocument();
  await expect.element(progress.getByRole('listitem')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .not.toBeInTheDocument();
  await expect.element(composer.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  expect(model.bodies).toEqual([]);
});
it('offers a different question or dataset after a text-only reply and retains the last request', async () => {
  await findDataKeys();
  stubFindDataModel([
    () =>
      modelText(
        'A map needs geography. This dataset has Rent and Year. Try a rent table over time.',
      ),
    () => modelText('This data still has no geography.'),
  ]);
  network();
  const studio = await buildFindDataChart();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  const question = 'Map rent & prices?';
  await request.fill(question);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent(
      'A map needs geography. This dataset has Rent and Year. Try a rent table over time.',
    );
  await expect.element(studio.getByRole('region', { name: 'Data request' })).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: 'Find other data' }))
    .toHaveAttribute('href', `#/new/find?q=${encodeURIComponent(question)}`);
  await expect
    .element(studio.getByRole('button', { name: 'Retry', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Ask differently', exact: true }).click();
  await expect.element(request).toHaveValue(question);
  await expect.element(request).toHaveFocus();
  const revision = 'Then show city rent on a map';
  await request.fill(revision);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent('This data still has no geography.');
  await studio.getByRole('button', { name: 'Ask differently', exact: true }).click();
  await expect.element(request).toHaveValue(revision);
});
it('renders sparse metadata without empty separators or examples and disables a cleared composer', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([
        { provider: 'hud', slug: 'fair-market-rents', name: FAIR_MARKET_RENTS.name },
      ]),
  });
  const studio = await buildFindDataChart();
  const describe = studio.getByRole('region', { name: 'Data request' });
  await expect.element(describe.getByText('HUD', { exact: true })).toBeVisible();
  await expect
    .element(describe.getByText('Try one of these', { exact: true }))
    .not.toBeInTheDocument();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await request.fill('');
  await expect.element(request).toHaveValue('');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  expect(model.bodies).toEqual([]);
});
it('keeps long dataset names and account emails within the minimum panel width', async () => {
  await findDataKeys({ model: false });
  const email = `${'long-account-name'.repeat(12)}@example.com`;
  await keepOpenDataKey(OD_KEY, { remember: false, email });
  stubFindDataModel([]);
  const name = 'Public dataset with a long name '.repeat(12);
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([{ ...FAIR_MARKET_RENTS, name }]) });
  const studio = await renderStudio({ hash: '#/new/find' });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  const edge = studio.getByRole('separator', { name: 'Resize assistant' });
  await expect.element(edge).toBeVisible();
  await edge.element().focus();
  await studio.userEvent.keyboard('{Home}');
  await expect.element(edge).toHaveAttribute('aria-valuenow', '280');
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  const status = steps.getByText(`Connected as ${email}`, { exact: true });
  await expect.element(status).toHaveAttribute('title', `Connected as ${email}`);
  expect(status.element().scrollWidth).toBeGreaterThan(status.element().clientWidth);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  expect(panel.element().scrollWidth).toBe(panel.element().clientWidth);
  await panel.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  expect(
    getComputedStyle(
      panel
        .getByRole('heading', { name: 'Use an OpenAI-compatible endpoint', level: 4, exact: true })
        .element(),
    ).font,
  ).toBe(
    getComputedStyle(
      panel.getByRole('heading', { name: 'Model , current step,', exact: true }).element(),
    ).font,
  );
  await panel.getByRole('textbox', { name: 'Base URL', exact: true }).fill(MODEL_BASE);
  await panel.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await panel.getByRole('button', { name: 'Connect', exact: true }).click();
  const title = panel
    .getByRole('region', { name: 'Data request' })
    .getByText(name.trim(), { exact: true });
  await expect.element(title).toHaveAttribute('title', name);
  expect(title.element().scrollWidth).toBeGreaterThan(title.element().clientWidth);
  expect(panel.element().scrollWidth).toBe(panel.element().clientWidth);
});
it('fills a cleared composer with real-column examples without sending', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([
        {
          ...FAIR_MARKET_RENTS,
          temporal_coverage_start: undefined,
          temporal_coverage_end: undefined,
          columns,
        },
      ]),
  });
  const studio = await buildFindDataChart();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue(QUESTION);
  await request.fill('');
  await expect.element(request).toHaveValue('');
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Rent by State', exact: true }).click();
  await expect.element(request).toHaveValue('Rent by State');
  await expect.element(request).toHaveFocus();
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  expect(model.bodies).toEqual([]);
});
it('omits measure requests for text-only data chosen from public search', async () => {
  await findDataKeys();
  const model = stubFindDataModel([]);
  stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([{ ...FAIR_MARKET_RENTS, columns: [{ name: 'State', type: 'text' }] }]),
  });
  const studio = await buildFindDataChart();
  const describe = studio.getByRole('region', { name: 'Data request' });
  await expect.element(describe.getByText('State', { exact: true })).toBeVisible();
  await expect
    .element(describe.getByText('Try one of these', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  expect(model.bodies).toEqual([]);
});
it('waits for an endpoint model choice in the setup step and shares it with the composer', async () => {
  await findDataKeys({ openData: false, model: false });
  await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
  localStorage.removeItem('openstudio.assistant.modelChoice');
  const model = stubFindDataModel([]);
  network();
  const studio = await buildFindDataChart();
  await forgetProvider(studio);
  await keepKey('custom', 'model-test-key', { remember: false, baseUrl: MODEL_BASE });
  localStorage.removeItem('openstudio.assistant.modelChoice');
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  const search = studio.getByRole('form', { name: 'Search public data', exact: true });
  await search.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await search.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  await expect
    .element(steps.getByRole('listitem').nth(1))
    .toMatchTextContent(/^2Model, not started,$/);
  await steps.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await steps.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  await steps.getByRole('button', { name: 'Use this key', exact: true }).click();
  await expect.element(steps.getByText('Custom endpoint connected', { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      steps
        .getByRole('listitem')
        .elements()
        .map((step) => step.textContent?.replace(/\s+/g, ' ').trim()),
    )
    .toEqual([
      'OpenData, done, ConnectedDisconnect',
      '2Model, current step, Custom endpoint connectedChoose the model that will write the query. You can change it later from the composer.Choose a model',
    ]);
  await expect
    .element(
      steps.getByText(
        'Choose the model that will write the query. You can change it later from the composer.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('region', { name: 'Data request' }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('heading', { name: 'Data request', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
  await steps.getByRole('button', { name: 'Model: Choose a model', exact: true }).click();
  const picker = studio.getByRole('dialog', { name: 'Model', exact: true });
  await expect.element(picker.getByRole('textbox', { name: 'Model', exact: true })).toHaveValue('');
  await picker.getByRole('textbox', { name: 'Model', exact: true }).fill('my-model');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(steps).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Assistant request' })
        .getByRole('button', { name: 'Model: my-model', exact: true }),
    )
    .toHaveTextContent('my-model');
  await expect.element(studio.getByRole('region', { name: 'Data request' })).toBeVisible();
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
  expect(model.bodies).toEqual([]);
});

it('keeps the find-data progress log mounted while idle and fills it after Send', async () => {
  await findDataKeys();
  const response = Promise.withResolvers<Response>();
  stubFindDataModel([() => response.promise]);
  network();
  const studio = await buildFindDataChart();
  const progress = studio.getByRole('log', { name: 'Find data progress' });
  await expect.element(progress).toBeInTheDocument();
  await expect.element(progress.getByRole('listitem')).not.toBeInTheDocument();
  expect(progress.element().getBoundingClientRect().height).toBe(0);
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(progress).toMatchTextContent(/^Checking the data$/);
  response.resolve(modelText('No table fits.'));
  await expect
    .element(studio.getByRole('article', { name: 'Assistant reply' }))
    .toHaveTextContent('No table fits.');
});
it.each([
  ['Paste a key', 'Paste a key'],
  ['Use an endpoint', 'Use an OpenAI-compatible endpoint'],
  ['Sign in with OpenRouter', 'Finish in the OpenRouter window'],
])('find-data %s setup has a body-sized heading below the model step', async (action, title) => {
  await findDataKeys({ model: false });
  stubFindDataModel([]);
  network();
  vi.stubGlobal('open', () => ({ closed: false, close() {}, location: { href: '' } }));
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const studio = await buildFindDataChart();
  const steps = studio.getByRole('region', { name: 'Find data steps' });
  await steps.getByRole('button', { name: action, exact: true }).click();
  const heading = steps.getByRole('heading', { name: title, level: 4, exact: true });
  await expect.element(heading).toBeVisible();
  expect(getComputedStyle(heading.element()).font).toBe(
    getComputedStyle(
      steps
        .getByRole('heading', { name: 'Model , current step,', level: 3, exact: true })
        .element(),
    ).font,
  );
  if (action === 'Sign in with OpenRouter')
    await steps.getByRole('button', { name: 'Cancel', exact: true }).click();
});

it('example buttons wrap long requests and become unavailable in a viewer', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  stubOpenData({
    '/v1/discover/batch': () =>
      discoverResponse([
        {
          ...FAIR_MARKET_RENTS,
          columns: [
            { name: 'county_group', type: 'varchar' },
            { name: 'median_monthly_housing_cost', type: 'double' },
          ],
        },
      ]),
  });
  const studio = await buildFindDataChart();
  const edge = studio.getByRole('separator', { name: 'Resize assistant' });
  await expect.element(edge).toBeVisible();
  await edge.element().focus();
  await studio.userEvent.keyboard('{Home}');
  await expect.element(edge).toHaveAttribute('aria-valuenow', '280');
  const example = studio.getByRole('region', { name: 'Data request' }).getByRole('button', {
    name: 'Change in median_monthly_housing_cost from 2005 to 2025 for each county_group',
    exact: true,
  });
  await expect.element(example).toBeVisible();
  expect(example.element().getBoundingClientRect().height).toBeGreaterThan(28);
  expect(example.element().scrollWidth).toBeLessThanOrEqual(example.element().clientWidth);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart route');
  await holdChartLock(route.id, true);
  await expect.element(example).toBeDisabled();
  await example.click({ force: true });
  await expect
    .element(studio.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
});

it('shows the read-only explanation once when OpenData asks a connected account to sign up', async () => {
  await findDataKeys();
  stubFindDataModel([proposalAnswers()[0]]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      Response.json(
        { reason: 'signup_required', detail: 'Sign up to keep searching.' },
        { status: 429 },
      ),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('alert')).toHaveTextContent('Sign up to keep searching.');
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart route');
  await holdChartLock(route.id, true);
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toBeDisabled();
  expect(
    panel
      .getByText('This chart is read-only in this tab.', { exact: true })
      .elements()
      .map((line) => line.textContent),
  ).toEqual(['This chart is read-only in this tab.']);
});

it('keeps pasted rows after connecting a pending OpenData popup', async () => {
  await findDataKeys({ openData: false });
  const model = stubFindDataModel([]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect.element(panel.getByText('Waiting for OpenData', { exact: true })).toBeVisible();
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Preview your data', exact: true })
    .click();
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await popup.reply();
  await expect
    .element(panel.getByText('Connected to OpenData as author@example.com', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('region', { name: 'Data request', exact: true }))
    .not.toBeInTheDocument();
  const grid = studio.getByRole('grid', { name: 'Data editor' });
  expect(
    grid
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['RowCityPopulation', '1Chicago2700000', '2Des Moines210000']);
  expect(model.bodies).toEqual([]);
});

it('shows bound SQL and opens the same parameters for preview and proposal steps', async () => {
  await findDataKeys();
  const sql = 'SELECT State, Rent FROM "hud/fair-market-rents" WHERE State = ?';
  stubFindDataModel([
    () =>
      modelTools([
        {
          name: 'preview_query',
          input: { sql, params: ['Texas'], description: 'Checking Texas rent.' },
        },
      ]),
    () =>
      modelTools([
        {
          name: 'propose_data',
          input: {
            sql,
            params: ['Texas'],
            description: 'Texas rents.',
            title: 'Texas rent',
            dataset: 'hud/fair-market-rents',
          },
        },
      ]),
    () => modelText(),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, rows: [['Texas', 1100]], row_count: 1 }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Use this data', exact: true }))
    .toBeEnabled();
  const progress = studio.getByRole('log', { name: 'Find data progress' });
  for (const step of [
    progress.getByRole('listitem').nth(0),
    progress.getByRole('listitem').nth(1),
  ]) {
    await step.getByRole('button', { name: 'Show query', exact: true }).click();
    await expect
      .element(step.getByRole('region', { name: 'Query', exact: true }))
      .toHaveTextContent(`SELECT State, Rent FROM "hud/fair-market-rents" WHERE State = 'Texas'`);
    await expect
      .element(step.getByRole('link', { name: 'Open in OpenData', exact: true }))
      .toHaveAttribute(
        'href',
        'https://tryopendata.ai/sandbox?dataset=hud%2Ffair-market-rents&sql=SELECT+State%2C+Rent+FROM+%22hud%2Ffair-market-rents%22+WHERE+State+%3D+%27Texas%27',
      );
  }
});
