/** Visible acceptance for setup, progress, the app-made plan and using it in the editor. */
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { App } from '../app/App';
import { parseAppRoute } from '../app/routes';
import { CONNECT_CALLBACK, CONNECT_RESUME, CONNECT_SESSION } from '../opendata/connect-names';
import { openStore } from '../store/open-store';
import { changeProvider, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdAutosave } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { paste } from '../test/clipboard';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  MODEL_BASE,
  modelText,
  modelTools,
  OD_KEY,
  PREVIEW_STEP,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  SQL,
  sendFindData,
  stubFindDataModel,
} from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import {
  CONNECT_EMAIL,
  connectedResponse,
  fakeOpenDataPopup,
  savedOpenDataReturn,
  watchConnectConsole,
} from '../test/opendata-connect';
import { failChartWrites } from '../test/storage';
import {
  DATA_LIMITATION_COPY,
  DATA_SHAPING_COPY,
  FIND_DATA_MODEL_COPY,
  findDataPrivacyCopy,
  OPENDATA_GET_KEY_COPY,
  OPENDATA_KEY_COPY,
  OPENDATA_PASTE_COPY,
  REMEMBER_DEVICE_COPY,
  SHOW_QUERY_COPY,
  USE_DATA_COPY,
  VIEW_OPENDATA_COPY,
} from './assistant-copy';
import { getOpenDataKey, keepOpenDataKey, keyLines } from './keys/vault';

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
  await expect
    .element(panel.getByRole('heading', { name: 'OpenData , current step,', exact: true }))
    .toBeVisible();
  await expect
    .element(
      panel.getByRole('heading', { name: `${FIND_DATA_MODEL_COPY} , not started,`, exact: true }),
    )
    .toBeVisible();
  const steps = panel.getByRole('list').getByRole('listitem');
  expect(steps.elements().map((step) => step.textContent?.trim())).toEqual([
    '1OpenData, current step, A free OpenData account finds and queries public datasets.Connect OpenDataPaste a key insteadPaste an OpenData keyOpenData keyGet a keyRemember on this deviceOff, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it.Use this key',
    '2Model, not started,',
  ]);
  await expect.element(panel.getByText('1', { exact: true })).toBeVisible();
  await expect.element(panel.getByText('2', { exact: true })).toBeVisible();
  await expect
    .element(
      panel.getByRole('link', {
        name: 'Sign up for OpenData (free) to use this data',
        exact: true,
      }),
    )
    .not.toBeInTheDocument();
  await expect.element(panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true })).not.toBeVisible();
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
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
  const connect = openDataStep.getByRole('button', { name: 'Connect OpenData', exact: true });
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
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await expect.element(step.getByLabelText(OPENDATA_KEY_COPY, { exact: true })).toBeVisible();
  await expect.element(step.getByText('Connected', { exact: true })).not.toBeInTheDocument();
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key', exact: true }).click();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByText(findDataPrivacyCopy('Custom endpoint'), { exact: true }))
    .toBeVisible();
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
  await sendFindData(studio);
  await expect
    .element(step.getByRole('link', { name: 'Sign up for OpenData (free) to use this data' }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('heading', { name: proposedData().proposal.title, exact: true }))
    .toBeVisible();
});

it('shows progress and the complete plan with an outline and eight rows', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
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
  const answers = [...proposalAnswers(), ...proposalAnswers()];
  const model = stubFindDataModel(answers);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const use = panel.getByRole('button', { name: USE_DATA_COPY, exact: true });
  await expect.element(use).toBeEnabled();
  await expect
    .poll(() => getComputedStyle(use.element()).backgroundColor)
    .toBe(tokenColor('--accent'));
  await expect.poll(() => getComputedStyle(use.element()).color).toBe(tokenColor('--accent-ink'));
  await panel.getByRole('textbox', { name: 'Request' }).fill('Only show 2025');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveFocus();
  // A revision started in the composer returns focus there.
  await expect.poll(() => model.bodies.length).toBe(answers.length);
  await expect.element(use).toBeEnabled();
  await expect.element(request).toHaveFocus();
  expect(model.bodies[3].messages.at(-1)).toEqual({ role: 'user', content: 'Only show 2025' });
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
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByText('Checking rent by state.', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Proceed' })).not.toBeInTheDocument();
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

it('Use this data keeps the panel open and waits before suggesting three candidates', async () => {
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
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: USE_DATA_COPY, exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Data editor', exact: true })
        .getByText('Illinois', { exact: true }),
    )
    .toBeVisible();
  await expect.element(panel).toBeVisible();
  const choices = panel.getByRole('group', { name: 'Suggested charts', exact: true });
  await expect
    .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue('');
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
  await expect.element(choices).not.toBeInTheDocument();
  await panel
    .getByRole('region', { name: 'Next step', exact: true })
    .getByRole('button', { name: 'Suggest charts', exact: true })
    .click();
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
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
  await sendFindData(studio);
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
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key', exact: true }).click();
  await sendFindData(studio);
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
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  const key = panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true });
  await key.fill('bad-key');
  await panel.getByRole('button', { name: 'Use this key', exact: true }).click();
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
  await expect.element(steps.nth(0).getByText('Connected', { exact: true })).toBeVisible();
  await expect
    .element(
      steps.nth(0).getByRole('link', { name: 'Sign up for OpenData (free) to use this data' }),
    )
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
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  await changeProvider(studio);
  const modelStep = panel.getByRole('list').first().getByRole('listitem').nth(1);
  await expect
    .element(modelStep.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await modelStep.getByRole('button', { name: 'Cancel' }).click();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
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
  await sendFindData(studio);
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
  await sendFindData(studio);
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

it('connects an account that has no email address and names no account', async () => {
  await findDataKeys({ openData: false });
  stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': () =>
      Response.json(
        { key: OD_KEY, email: '', expires_at: '2027-03-01T00:00:00Z' },
        { status: 201 },
      ),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
  expect(await getOpenDataKey()).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    remembered: true,
  });
});

it('connects from step 1, labels the account, resumes the request and keeps the key private', async () => {
  const consoleWatch = watchConnectConsole();
  await findDataKeys({ openData: false });
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect.element(panel.getByText('Waiting for OpenData', { exact: true })).toBeVisible();
  await popup.reply();
  await sendFindData(studio);
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await expect
    .element(studio.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('heading', { name: 'Rent by state', exact: true }))
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  const kept = await getOpenDataKey();
  expect(kept).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    email: CONNECT_EMAIL,
    remembered: true,
  });
  expect(await keyLines()).toEqual([
    { provider: 'custom', label: '••••-key', remembered: false, baseUrl: MODEL_BASE },
  ]);
  expect(JSON.stringify(Object.entries(sessionStorage))).not.toContain(OD_KEY);
  expect(JSON.stringify(model.bodies)).not.toContain(OD_KEY);
  expect(panel.element().textContent).not.toContain(OD_KEY);
  expect(
    network.requests
      .filter((request) => JSON.stringify(request).includes(OD_KEY))
      .map((request) => ({ path: request.path, authorization: request.headers.authorization })),
  ).toEqual([
    { path: '/v1/query', authorization: `Bearer ${OD_KEY}` },
    { path: '/v1/query', authorization: `Bearer ${OD_KEY}` },
  ]);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  const { store } = await openStore();
  await panel.getByRole('button', { name: USE_DATA_COPY, exact: true }).click();
  await expect.poll(async () => await store.getAssistant(route.id)).not.toBeNull();
  expect(JSON.stringify(await store.getAssistant(route.id))).not.toContain(OD_KEY);
  const exchangeBody = network.requests.find(({ path }) => path === '/v1/auth/app-keys')?.body;
  if (
    !exchangeBody ||
    typeof exchangeBody !== 'object' ||
    !('code_verifier' in exchangeBody) ||
    typeof exchangeBody.code_verifier !== 'string'
  )
    throw new Error('Missing verifier');
  consoleWatch.expectPrivate(exchangeBody.code_verifier);
});

it('Disconnect forgets the account and returns step 1 to setup', async () => {
  await findDataKeys({ openData: false, model: false });
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply();
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .not.toBeInTheDocument();
  expect(await getOpenDataKey()).toBeNull();
});

it.each([
  ['denied', { error: 'access_denied' }, 'OpenData wasn’t connected.', false],
  ['expired code', { code: 'expired-code' }, 'This authorization code expired.', true],
  [
    'wrong state',
    { code: 'returned-code', state: 'wrong-state' },
    'OpenData connection did not match this tab. Connect again.',
    false,
  ],
])('refuses %s on step 1', async (_name, callback, message, exchange) => {
  await findDataKeys({ openData: false, model: false });
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': () =>
      Response.json({ detail: 'This authorization code expired.' }, { status: 400 }),
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply(callback);
  if (_name === 'denied') {
    await expect.element(panel.getByText(message, { exact: true })).toBeVisible();
    await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
    expect(getComputedStyle(panel.getByText(message, { exact: true }).element()).color).toBe(
      tokenColor('--muted'),
    );
  } else await expect.element(panel.getByRole('alert')).toHaveTextContent(message);
  expect(
    network.requests
      .filter((request) => request.path === '/v1/auth/app-keys')
      .map(({ method, path, body }) => ({ method, path, body })),
  ).toEqual(
    exchange
      ? [
          {
            method: 'POST',
            path: '/v1/auth/app-keys',
            body: {
              code: 'expired-code',
              code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
            },
          },
        ]
      : [],
  );
  expect(await getOpenDataKey()).toBeNull();
});

it('aborts quietly on Cancel', async () => {
  await findDataKeys({ openData: false, model: false });
  const network = openDataNetwork();
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.address;
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.poll(popup.isClosed).toBe(true);
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
  expect(network.requests.map((request) => request.path)).toEqual(['/v1/discover/batch']);
});

it('offers a same-tab fallback when the connect popup is blocked', async () => {
  await findDataKeys({ openData: false, model: false });
  openDataNetwork();
  vi.spyOn(window, 'open').mockReturnValue(null);
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('Allow popups or connect OpenData in this tab.');
  await expect
    .element(panel.getByRole('button', { name: 'Connect in this tab', exact: true }))
    .toBeEnabled();
});

it('Disconnect preserves the plan and does not restart a run when remembered deletion fails', async () => {
  await findDataKeys({ openData: false });
  await keepOpenDataKey(OD_KEY, { remember: true });
  const model = stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: 'Rent by state', exact: true }))
    .toBeVisible();
  // The plan shows after the second of the run's three requests; wait for the run's last one.
  await expect.poll(() => model.bodies.length).toBe(proposalAnswers().length);
  const before = structuredClone(model.bodies);
  const deletion = vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(() => {
    throw new DOMException('Storage unavailable', 'UnknownError');
  });
  onTestFinished(() => {
    deletion.mockRestore();
  });
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent(
      'OpenStudio couldn’t forget the OpenData key. Try again or clear this site’s data.',
    );
  await expect
    .element(panel.getByRole('heading', { name: 'Rent by state', exact: true }))
    .toBeVisible();
  expect(model.bodies).toEqual(before);
  expect(await getOpenDataKey()).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    remembered: true,
  });
  deletion.mockRestore();
});

it.each([
  true,
  false,
])('restores a chart request after a same-tab return and clears its saved state (approved: %s)', async (approved) => {
  await findDataKeys({ openData: false, model: false });
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  await studio.rerender(<p>Chart closed for navigation</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect
    .element(studio.getByText('Chart closed for navigation', { exact: true }))
    .toBeVisible();
  savedOpenDataReturn(
    route.id,
    approved
      ? { code: 'returned-code', state: 'saved-state' }
      : { error: 'access_denied', state: 'saved-state' },
  );
  await studio.rerender(<App />);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  if (approved) {
    await expect
      .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
      .toBeVisible();
    await expect
      .element(panel.getByRole('button', { name: 'Use an endpoint', exact: true }))
      .toBeVisible();
  } else {
    await expect
      .element(panel.getByText('OpenData wasn’t connected.', { exact: true }))
      .toBeVisible();
    await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
    await expect
      .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
      .toBeVisible();
  }
  expect(Object.fromEntries(Object.entries(sessionStorage))).toEqual({});
  expect(
    network.requests
      .filter(({ path }) => path === '/v1/auth/app-keys')
      .map(({ method, path, body }) => ({ method, path, body })),
  ).toEqual(
    approved
      ? [
          {
            method: 'POST',
            path: '/v1/auth/app-keys',
            body: { code: 'returned-code', code_verifier: 'a'.repeat(43) },
          },
        ]
      : [],
  );
});

it('Disconnect aborts an active data request and returns to OpenData setup', async () => {
  await findDataKeys();
  const started = Promise.withResolvers<void>();
  stubFindDataModel([
    (_body, signal) => {
      started.resolve();
      return untilAborted(signal);
    },
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await started.promise;
  await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
  await studio.getByRole('button', { name: 'Disconnect OpenData', exact: true }).click();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  await expect.element(panel.getByText('Connected', { exact: true })).not.toBeInTheDocument();
  expect(await getOpenDataKey()).toBeNull();
});

it('accepts the reply from a severed popup after focus returns to OpenStudio', async () => {
  await findDataKeys({ openData: false, model: false });
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.address;
  const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  onTestFinished(() => {
    focus.mockRestore();
  });
  popup.close();
  // A late callback is allowed even after OpenStudio regains focus. Time belongs to the browser.
  vi.advanceTimersByTime(1000);
  await popup.reply();
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
});

it.each([
  'unreadable',
  'another chart',
])('keeps the returned key and shows the outcome on this chart with %s resume state', async (kind) => {
  await findDataKeys({ openData: false, model: false });
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': connectedResponse,
  });
  const studio = await buildFindDataChart();
  await studio.rerender(<p>Chart closed for navigation</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect
    .element(studio.getByText('Chart closed for navigation', { exact: true }))
    .toBeVisible();
  savedOpenDataReturn('another-chart');
  if (kind === 'unreadable') sessionStorage.setItem(CONNECT_RESUME, '{');
  await studio.rerender(<App />);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  if (kind === 'unreadable')
    await expect
      .element(panel.getByRole('alert'))
      .toHaveTextContent('The saved OpenData request could not be read. Start again.');
  await expect
    .element(panel.getByText(`Connected to OpenData as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
  expect(await getOpenDataKey()).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    remembered: true,
    email: CONNECT_EMAIL,
  });
  expect(
    network.requests.filter(({ path }) => path === '/v1/auth/app-keys').map(({ body }) => body),
  ).toEqual([{ code: 'returned-code', code_verifier: 'a'.repeat(43) }]);
  expect(Object.entries(sessionStorage)).toEqual([]);
});

it('shows finishing instead of another handoff while a same-tab exchange is pending', async () => {
  await findDataKeys({ openData: false, model: false });
  const exchange = Promise.withResolvers<Response>();
  const network = stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': () => exchange.promise,
  });
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected chart');
  await studio.rerender(<p>Chart closed for navigation</p>);
  // The app unmounts only once this placeholder commits, so the next render mounts afresh.
  await expect
    .element(studio.getByText('Chart closed for navigation', { exact: true }))
    .toBeVisible();
  savedOpenDataReturn(route.id);
  await studio.rerender(<App />);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByText('Finishing OpenData connection', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Paste a key instead', exact: true }))
    .not.toBeInTheDocument();
  exchange.resolve(connectedResponse());
  await expect
    .element(panel.getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }))
    .toBeVisible();
  expect(
    network.requests.filter(({ path }) => path === '/v1/auth/app-keys').map(({ body }) => body),
  ).toEqual([{ code: 'returned-code', code_verifier: 'a'.repeat(43) }]);
});

it('a failed chart flush keeps the OpenData handoff in this tab without saving credentials', async () => {
  await findDataKeys({ openData: false, model: false });
  openDataNetwork();
  vi.spyOn(window, 'open').mockReturnValue(null);
  onTestFinished(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  const studio = await buildFindDataChart();
  holdAutosave();
  failChartWrites();
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Title', exact: true }).fill('Unsaved OpenData chart');
  await expect
    .element(
      studio.getByRole('button', { name: 'Unsaved OpenData chart, document menu', exact: true }),
    )
    .toBeVisible();
  const before = location.href;
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await panel.getByRole('button', { name: 'Connect in this tab', exact: true }).click();
  await expect
    .element(
      panel.getByText('The chart could not be saved. Try connecting in the popup again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(location.href).toBe(before);
  expect(sessionStorage.getItem(CONNECT_SESSION)).toBeNull();
  expect(sessionStorage.getItem(CONNECT_RESUME)).toBeNull();
  expect(sessionStorage.getItem(CONNECT_CALLBACK)).toBeNull();
  const saved = JSON.stringify(Object.entries(sessionStorage));
  expect(saved).not.toContain(OD_KEY);
  expect(saved).not.toContain('model-test-key');
});

it('a pasted key clears an earlier denied handoff outcome', async () => {
  await findDataKeys({ openData: false, model: false });
  openDataNetwork();
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply({ error: 'access_denied' });
  await expect
    .element(panel.getByText('OpenData wasn’t connected.', { exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key', exact: true }).click();
  await expect.element(panel.getByText('Connected', { exact: true })).toBeVisible();
  await expect
    .element(panel.getByText('OpenData wasn’t connected.', { exact: true }))
    .not.toBeInTheDocument();
});

it('the Data step waits for the data until the author pastes their own', async () => {
  openDataNetwork();
  const studio = await buildFindDataChart();
  const finding = studio.getByRole('heading', {
    name: `Waiting for data from ${DATASET.name}`,
    exact: true,
  });
  await expect.element(finding).toBeVisible();
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Preview your data' })
    .click();
  await expect.element(finding).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Data editor', exact: true })
        .getByText('Des Moines', { exact: true }),
    )
    .toBeVisible();
});
