/** Exercises find-data setup details: sparse metadata, long names, real-column examples, viewer limits, pasted rows and bound SQL. */

import { beforeAll, expect, it } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { paste } from '../test/clipboard';
import {
  buildFindDataChart,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  QUESTION,
  RESULT,
  sendFindData,
} from '../test/find-data';
import { MODEL_BASE, modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { connectedResponse, fakeOpenDataPopup } from '../test/opendata-connect';
import { renderStudio } from '../test/studio';
import { columns } from './find-data-setup.test-support';
import { keepOpenDataKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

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
    name: 'Change in Median monthly housing cost from 2005 to 2025 for each County group',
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

it('pasting rows cancels the pending OpenData popup and keeps the rows', async () => {
  await findDataKeys({ openData: false });
  const model = stubFindDataModel([]);
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect
    .element(
      panel.getByText(
        'Finish connecting in the OpenData window. If you closed it, open it again or paste a key.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await popup.reply();
  await expect.poll(popup.isClosed).toBe(true);
  expect(network.requests.map(({ path }) => path)).toEqual(['/v1/discover/batch']);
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

it('shows one query for identical preview and proposal parameters', async () => {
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
  await expect.element(progress.getByRole('listitem')).not.toBeInTheDocument();
  const step = studio.getByRole('region', { name: 'Data plan' });
  await step.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect
    .element(step.getByRole('region', { name: 'Query', exact: true }))
    .toHaveTextContent(sql);
  await expect
    .element(step.getByRole('region', { name: 'Parameters', exact: true }))
    .toHaveTextContent('["Texas"]');
  await expect
    .element(step.getByRole('link', { name: 'Open in OpenData', exact: true }))
    .toHaveAttribute(
      'href',
      'https://tryopendata.ai/sandbox?dataset=hud%2Ffair-market-rents&sql=SELECT+State%2C+Rent+FROM+%22hud%2Ffair-market-rents%22+WHERE+State+%3D+%27Texas%27',
    );
});
