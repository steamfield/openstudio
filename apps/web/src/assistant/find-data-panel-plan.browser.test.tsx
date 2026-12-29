/** Exercises the find-data panel's plan, run controls and key privacy once setup is done. */

import { beforeAll, expect, it } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { SHOW_QUERY_COPY, VIEW_OPENDATA_COPY } from '../opendata/copy';
import { openStore } from '../store/open-store';
import {
  closePanel,
  openSentOptions,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  OD_KEY,
  PREVIEW_STEP,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  SQL,
  sendFindData,
} from '../test/find-data';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import { tokenColor } from '../test/token-color';
import {
  DATA_LIMITATION_COPY,
  DATA_SHAPING_COPY,
  OPENDATA_KEY_COPY,
  PLAN_PROVENANCE_COPY,
  USE_DATA_COPY,
} from './assistant-copy';
import { openDataNetwork } from './find-data-panel.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

it('warns when the data service gives no completeness flag', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, truncated: undefined }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const plan = studio.getByRole('region', { name: 'Data plan', exact: true });
  await expect.element(plan.getByText('Completeness unknown', { exact: true })).toBeVisible();
  await expect.element(plan.getByRole('button', { name: 'Use this data' })).toBeEnabled();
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
  await expect.element(plan.getByText('All query rows received', { exact: true })).toBeVisible();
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
  await expect.element(plan.getByText(PLAN_PROVENANCE_COPY, { exact: true })).toBeVisible();
  await plan.getByRole('button', { name: SHOW_QUERY_COPY, exact: true }).click();
  await expect.element(plan.getByRole('region', { name: 'Query' })).toHaveTextContent(SQL);
  await expect.element(plan.getByRole('region', { name: 'Parameters' })).not.toBeInTheDocument();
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
    .toBe(tokenColor('accent'));
  await expect.poll(() => getComputedStyle(use.element()).color).toBe(tokenColor('accent-ink'));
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
  await expect
    .element(studio.getByRole('button', { name: 'Choose chart type', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(
      panel
        .getByRole('log', { name: 'Find data progress' })
        .getByText('Previewing query results', { exact: true }),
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
  await plan.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect.element(plan.getByRole('region', { name: 'Query' })).toHaveTextContent(proposal.sql);
  await expect
    .element(plan.getByRole('region', { name: 'Parameters' }))
    .toHaveTextContent('[42,2020,"Iowa"]');
});

it('Back to chat leaves an OpenData replacement unapplied and ordinary edits work again', async () => {
  await findDataKeys();
  const question = 'Could you get more years from OpenData?';
  stubFindDataModel([
    ...proposalAnswers(),
    () => modelTools([{ name: 'revise_opendata', input: { question } }]),
    ...proposalAnswers(),
    () => modelTools([{ name: 'text_set', input: { key: 'title', text: 'State rents' } }]),
    () => modelText('Updated the title.'),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const use = panel.getByRole('button', { name: 'Use this data' });
  await use.click();
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill(question);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(use).toBeEnabled();
  await panel.getByRole('button', { name: 'Back to chat' }).click();
  await expect.element(use).not.toBeInTheDocument();
  await expect.element(panel.getByRole('log').getByText(question, { exact: true })).toBeVisible();
  await request.fill('Change the chart title to State rents');
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(panel.getByText('Updated the title.', { exact: true })).toBeVisible();
  await closePanel(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await expect.element(undo).toHaveAccessibleDescription('Use OpenData data');
  await undo.click();
  await expect.element(undo).toBeDisabled();
});

it('a new conversation discards the pending OpenData plan and returns to the original table', async () => {
  await findDataKeys();
  const question = 'Get one more year of rent data';
  stubFindDataModel([
    ...proposalAnswers(),
    () => modelTools([{ name: 'revise_opendata', input: { question } }]),
    ...proposalAnswers(),
  ]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const use = panel.getByRole('button', { name: 'Use this data' });
  await use.click();
  const request = panel.getByRole('textbox', { name: 'Request', exact: true });
  await request.fill(question);
  await panel.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(use).toBeEnabled();
  await panel.getByRole('button', { name: 'Assistant options', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'New conversation', exact: true }).click();
  await expect.element(panel.getByRole('region', { name: 'Next step' })).toBeVisible();
  await expect.element(use).not.toBeInTheDocument();
  await expect.element(request).toHaveValue('');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Use OpenData data');
});

it('the sharing options distinguish the current chart from new OpenData previews', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  await studio.getByRole('button', { name: 'Use this data' }).click();
  const options = await openSentOptions(studio);
  await expect
    .element(
      options.getByText(
        'For data changes, the model can review the saved query and up to 50 public preview rows. OpenData receives searches and queries.',
        { exact: true },
      ),
    )
    .toBeVisible();
});
