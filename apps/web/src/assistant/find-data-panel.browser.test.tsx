/** Visible acceptance for setup, progress, the app-made plan and using it in the editor. */
import { beforeAll, expect, it } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  modelText,
  modelTools,
  OD_KEY,
  PREVIEW_STEP,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  SQL,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import {
  DATA_LIMITATION_COPY,
  DATA_SHAPING_COPY,
  FIND_DATA_DONE_COPY,
  FIND_DATA_MODEL_COPY,
  findDataPrivacyCopy,
  OPENDATA_GET_KEY_COPY,
  OPENDATA_KEY_COPY,
  OPENDATA_PASTE_COPY,
  OPENDATA_SETUP_COPY,
  REMEMBER_DEVICE_COPY,
  REVISE_DATA_COPY,
  SHOW_QUERY_COPY,
  USE_DATA_COPY,
  VIEW_OPENDATA_COPY,
} from './assistant-copy';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

function openDataNetwork() {
  return stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}
it('shows two numbered setup steps with OpenData before the model and a checked remember option', async () => {
  await findDataKeys({ openData: false, model: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('heading', { name: 'OpenData', exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('heading', { name: FIND_DATA_MODEL_COPY, exact: true }))
    .toBeVisible();
  const steps = panel.getByRole('list').getByRole('listitem');
  expect(steps.elements().map((step) => step.textContent)).toEqual([
    expect.stringContaining(OPENDATA_SETUP_COPY),
    expect.stringContaining(FIND_DATA_MODEL_COPY),
  ]);
  await expect.element(panel.getByText('1', { exact: true })).toBeVisible();
  await expect.element(panel.getByText('2', { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('link', { name: OPENDATA_SETUP_COPY, exact: true }))
    .toHaveAttribute('href', 'https://tryopendata.ai/sign-up');
  await expect.element(panel.getByText(OPENDATA_PASTE_COPY, { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('link', { name: OPENDATA_GET_KEY_COPY, exact: true }))
    .toHaveAttribute('href', 'https://tryopendata.ai/settings/api-keys?name=OpenStudio');
  await expect
    .element(panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }))
    .toHaveAttribute('type', 'password');
  const openDataStep = steps.nth(0);
  const remember = openDataStep.getByRole('checkbox', { name: REMEMBER_DEVICE_COPY, exact: true });
  await openDataStep.getByLabelText(OPENDATA_KEY_COPY).fill(OD_KEY);
  const connect = openDataStep.getByRole('button', { name: 'Connect OpenData' });
  await expect.element(connect).toBeEnabled();
  await expect
    .poll(() => getComputedStyle(connect.element()).backgroundColor)
    .toBe(tokenColor('--accent'));
  await expect.element(remember).toBeChecked();
  await openDataStep.getByText(REMEMBER_DEVICE_COPY, { exact: true }).click();
  await expect.element(remember).not.toBeChecked();
});

it('marks OpenData done after pasting its key and names both services in the privacy sentence', async () => {
  await findDataKeys({ openData: false, model: true });
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const step = panel.getByRole('list').getByRole('listitem').first();
  await expect.element(step.getByLabelText(OPENDATA_KEY_COPY, { exact: true })).toBeVisible();
  await expect
    .element(step.getByText(FIND_DATA_DONE_COPY, { exact: true }))
    .not.toBeInTheDocument();
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect.element(step.getByText(FIND_DATA_DONE_COPY, { exact: true })).toBeVisible();
  await expect.element(panel.getByRole('region', { name: 'Find data steps' })).toHaveFocus();
  await expect
    .element(step.getByRole('link', { name: OPENDATA_SETUP_COPY }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByText(findDataPrivacyCopy('Custom endpoint'), { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('heading', { name: proposedData().proposal.title, exact: true }))
    .toBeVisible();
});

it('shows progress and the complete plan with an outline and eight rows', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const plan = panel.getByRole('region', { name: 'Data plan', exact: true });
  await expect.element(plan.getByRole('heading', { name: 'Rent by state' })).toBeVisible();
  await expect.element(plan.getByText('9 rows · 2 columns', { exact: true })).toBeVisible();
  const table = plan.getByRole('grid', { name: 'First 8 rows' });
  await expect.element(table.getByRole('columnheader', { name: 'State' })).toBeVisible();
  expect(
    table
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(RESULT.columns);
  expect(
    table
      .getByRole('row')
      .elements()
      .slice(1)
      .map((row) => row.textContent),
  ).toEqual(RESULT.rows.slice(0, 8).map((row) => row.map(String).join('')));
  await expect
    .element(plan.getByText('Source: U.S. Department of Housing and Urban Development'))
    .toBeVisible();
  await expect.element(plan.getByText(DATASET.name, { exact: true })).toBeVisible();
  await expect
    .element(plan.getByText(proposedData().proposal.description, { exact: true }))
    .toBeVisible();
  await expect.element(plan.getByText('2005–2025', { exact: true })).toBeVisible();
  await expect.element(plan.getByText('Updated Oct 1, 2025', { exact: true })).toBeVisible();
  await expect
    .element(plan.getByRole('link', { name: VIEW_OPENDATA_COPY }))
    .toHaveAttribute('href', DATASET.pageUrl);
  await expect.element(plan.getByRole('heading', { name: DATA_SHAPING_COPY })).toBeVisible();
  for (const sentence of [
    'Year >= 2015',
    'Grouped by State',
    'Sorted by Rent DESC',
    'First 10 rows',
  ]) {
    await expect.element(plan.getByText(sentence, { exact: true })).toBeVisible();
  }
  await expect.element(plan.getByText(SQL, { exact: true })).not.toBeInTheDocument();
  await expect.element(plan.getByRole('heading', { name: DATA_LIMITATION_COPY })).toBeVisible();
  await expect.element(plan.getByText(DATASET.limitations[0], { exact: true })).toBeVisible();
  await expect
    .element(plan.getByText(DATASET.limitations[1], { exact: true }))
    .not.toBeInTheDocument();
  const progress = panel.getByRole('log', { name: 'Find data progress' });
  const preview = progress.getByRole('listitem').filter({ hasText: PREVIEW_STEP.sentence });
  await preview.getByRole('button', { name: SHOW_QUERY_COPY }).click();
  await expect
    .element(preview.getByRole('region', { name: 'Query' }))
    .toHaveTextContent(PREVIEW_STEP.sql ?? '');
  const proposalStep = progress
    .getByRole('listitem')
    .filter({ hasText: proposedData().proposal.description });
  await proposalStep.getByRole('button', { name: SHOW_QUERY_COPY }).click();
  await expect.element(proposalStep.getByRole('region', { name: 'Query' })).toHaveTextContent(SQL);
});

/** Resolves a design token to a browser colour without depending on the button's classes. */
function tokenColor(token: string) {
  const sample = document.createElement('span');
  sample.style.color = `var(${token})`;
  document.body.append(sample);
  const color = getComputedStyle(sample).color;
  sample.remove();
  return color;
}

it('makes Use this data primary and sends a revision', async () => {
  await findDataKeys();
  stubFindDataModel([...proposalAnswers(), ...proposalAnswers()]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const use = panel.getByRole('button', { name: USE_DATA_COPY, exact: true });
  await expect.element(use).toBeEnabled();
  expect(getComputedStyle(use.element()).backgroundColor).toBe(tokenColor('--accent'));
  expect(getComputedStyle(use.element()).color).toBe(tokenColor('--accent-ink'));
  await panel.getByRole('textbox', { name: REVISE_DATA_COPY }).fill('Only show 2025');
  await panel
    .getByRole('region', { name: 'Data plan' })
    .getByRole('button', { name: 'Send', exact: true })
    .click();
  await expect.element(panel.getByRole('region', { name: 'Find data steps' })).toHaveFocus();
});

it('keeps a pending run alive while the panel closes and reopens from the toolbar', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  const gate = Promise.withResolvers<void>();
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': async (_request, next) => {
      signal = next;
      await Promise.race([gate.promise, untilAborted(next)]);
      return Response.json({ ...RESULT, row_count: RESULT.rowCount });
    },
  });
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText('Checking rent by state.', { exact: true })).toBeVisible();
  expect(
    getComputedStyle(studio.getByRole('button', { name: 'Proceed' }).element()).backgroundColor,
  ).toBe(tokenColor('--accent'));
  await expect
    .element(
      panel
        .getByRole('log', { name: 'Find data progress' })
        .getByText('Checking the data', { exact: true }),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Close the assistant', exact: true }).click();
  await expect.element(panel).not.toBeInTheDocument();
  expect(signal?.aborted).toBe(false);
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await expect.element(panel.getByText('Checking rent by state.', { exact: true })).toBeVisible();
  gate.resolve();
  await expect
    .element(panel.getByRole('button', { name: USE_DATA_COPY, exact: true }))
    .toBeEnabled();
  expect(model.bodies[0].messages.filter(({ role }) => role === 'user')).toEqual([
    { role: 'user', content: expect.stringContaining(QUESTION) },
  ]);
});

it('Use this data keeps the panel open and lands on three candidates', async () => {
  await findDataKeys();
  const candidates = ['Rent comparison', 'Rent ranking', 'Rent table'];
  const captions = ['Compares states', 'Ranks rents', 'Lists state rents'];
  stubFindDataModel([
    ...proposalAnswers(),
    () =>
      modelTools(
        candidates.flatMap((title, index) => [
          { name: 'start_candidate', input: { title, caption: captions[index] } },
          { name: 'text_set', input: { key: 'title', text: title } },
        ]),
      ),
    () => modelText('Choose a chart.'),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: USE_DATA_COPY, exact: true }).click();
  await expect.element(panel).toBeVisible();
  const choices = panel.getByRole('group', { name: 'Suggested charts', exact: true });
  await expect.element(choices).toHaveFocus();
  await expect
    .element(choices.getByRole('button', { name: candidates[2], exact: true }))
    .toBeEnabled();
  expect(
    choices
      .getByRole('button')
      .elements()
      .map((button) => button.textContent),
  ).toEqual(candidates.map((title, index) => `${title}${captions[index]}`));
});

it('shows a run error and retries the original find-data request', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    () => new Response('Unavailable', { status: 503 }),
    ...proposalAnswers(),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: USE_DATA_COPY, exact: true }))
    .toBeEnabled();
  expect(model.bodies[1].messages).toEqual(model.bodies[0].messages);
});

it('never echoes an OpenData key in the conversation or any sent model request', async () => {
  await findDataKeys({ openData: false });
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: USE_DATA_COPY, exact: true }))
    .toBeEnabled();
  await expect
    .element(panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }))
    .not.toBeInTheDocument();
  const route = parseAppRoute(location.hash);
  expect(route.name).toBe('chart');
  if (route.name !== 'chart') throw new Error('Expected a chart route');
  const { store } = await openStore();
  expect(panel.element().textContent).not.toContain(OD_KEY);
  expect(
    panel
      .getByRole('log')
      .elements()
      .map((log) => log.textContent)
      .join(''),
  ).not.toContain(OD_KEY);
  expect(model.bodies).toHaveLength(3);
  expect(JSON.stringify(model.bodies)).not.toContain(OD_KEY);
  await panel.getByRole('button', { name: USE_DATA_COPY }).click();
  await expect.poll(async () => await store.getAssistant(route.id)).not.toBeNull();
  expect(JSON.stringify(await store.getAssistant(route.id))).not.toContain(OD_KEY);
});

it('keeps a refused OpenData key in the field without offering Retry', async () => {
  await findDataKeys({ openData: false, model: true });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const key = panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true });
  await key.fill('bad-key');
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect
    .element(
      panel.getByText('That doesn’t look like an OpenData key. It starts with od_live_.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(key).toHaveValue('bad-key');
  await expect
    .element(panel.getByRole('button', { name: 'Retry', exact: true }))
    .not.toBeInTheDocument();
});

it('shows the model setup after OpenData is connected', async () => {
  await findDataKeys({ model: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const steps = panel.getByRole('list').first().getByRole('listitem');
  await expect.element(steps.nth(0).getByText('Done', { exact: true })).toBeVisible();
  await expect
    .element(steps.nth(0).getByRole('link', { name: OPENDATA_SETUP_COPY }))
    .not.toBeInTheDocument();
  await expect
    .element(steps.nth(1).getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await expect.element(steps.nth(1).getByText('Connect again')).not.toBeInTheDocument();
});

it('lets a connected user change provider and cancel inside step two', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  await panel.getByRole('button', { name: 'Assistant options' }).click();
  await studio.getByRole('menuitem', { name: 'Change provider' }).click();
  const modelStep = panel.getByRole('list').first().getByRole('listitem').nth(1);
  await expect
    .element(modelStep.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await modelStep.getByRole('button', { name: 'Cancel' }).click();
  await expect.element(modelStep.getByText('Done', { exact: true })).toBeVisible();
});

it('shows singular counts, a fallback source and an unchanged query outline', async () => {
  await findDataKeys();
  const proposal = {
    ...proposedData().proposal,
    dataset: 'other/missing',
    sql: 'SELECT State FROM "other/missing"',
    params: [],
  };
  stubFindDataModel([
    () => modelTools([{ name: 'propose_data', input: proposal }]),
    () => modelText(),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      Response.json({
        columns: ['State'],
        types: ['VARCHAR'],
        rows: [['Illinois']],
        row_count: 1,
        truncated: false,
        warnings: [],
      }),
  });
  const studio = await buildFindDataChart();
  const plan = studio.getByRole('region', { name: 'Data plan' });
  await expect.element(plan.getByText('1 row · 1 column', { exact: true })).toBeVisible();
  await expect.element(plan.getByText('Taken as is', { exact: true })).toBeVisible();
  await expect.element(plan.getByText('other/missing', { exact: true })).toBeVisible();
  await expect
    .element(plan.getByRole('link', { name: VIEW_OPENDATA_COPY }))
    .toHaveAttribute('href', 'https://tryopendata.ai/datasets/other/missing');
});

it('shows parameter values in filter fragments', async () => {
  await findDataKeys();
  const proposal = {
    ...proposedData().proposal,
    sql: `SELECT ?, State, Rent FROM "hud/fair-market-rents" WHERE Year >= ? AND State = ? AND Note <> '?'`,
    params: [42, 2020, 'Iowa'],
  };
  stubFindDataModel([
    () => modelTools([{ name: 'propose_data', input: proposal }]),
    () => modelText(),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const plan = studio.getByRole('region', { name: 'Data plan' });
  await expect.element(plan.getByText('Year >= 2020', { exact: true })).toBeVisible();
  await expect.element(plan.getByText("State = 'Iowa'", { exact: true })).toBeVisible();
  await expect.element(plan.getByText("Note <> '?'", { exact: true })).toBeVisible();
});

it('explains the viewer tab without marking OpenData done', async () => {
  await findDataKeys({ openData: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route');
  await holdChartLock(route.id, true);
  const step = studio
    .getByRole('region', { name: 'Find data steps' })
    .getByRole('listitem')
    .first();
  await expect
    .element(step.getByText('This chart is read-only in this tab.', { exact: true }))
    .toBeVisible();
  await expect.element(step.getByText('Done', { exact: true })).not.toBeInTheDocument();
});
