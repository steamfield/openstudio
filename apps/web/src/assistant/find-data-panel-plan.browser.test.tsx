/** Exercises the find-data panel's plan, run controls and key privacy once setup is done. */

import { FIND_DATA_PROMPT } from '@openstudio/assistant/loop';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { applied } from '@openstudio/core/operations/social-layout.test-support';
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
import { editCell } from '../test/grid';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import { renderStudio } from '../test/studio';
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
  await expect
    .element(progress.getByText(proposedData().proposal.description, { exact: true }))
    .not.toBeInTheDocument();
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

it('Use this data keeps the request in the open panel and waits before suggesting three candidates', async () => {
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
    .toHaveValue(QUESTION);
  await expect
    .element(panel.getByRole('heading', { name: 'Data replaced', exact: true }))
    .toHaveFocus();
  await expect.element(choices).not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Clear', exact: true }).click();
  await panel
    .getByRole('region', { name: 'Next step', exact: true })
    .getByRole('button', { name: 'Explore chart ideas', exact: true })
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
  await panel.getByRole('button', { name: 'Change data', exact: true }).click();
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
  await panel.getByRole('button', { name: 'Change data', exact: true }).click();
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
  await studio.getByRole('button', { name: 'Change data', exact: true }).click();
  const options = await openSentOptions(studio);
  await expect
    .element(
      options.getByText(
        'A data change can send saved SQL and parameters to the model. OpenData may receive searches and SQL. The model may see up to 50 public preview rows.',
        { exact: true },
      ),
    )
    .toBeVisible();
});

const earlierQuery = SQL.replace('2015', '2010');
const followUp = 'Only show 2022';
async function staleReview(change: 'cell' | 'undo') {
  await findDataKeys();
  const original = proposedData();
  original.proposal.sql = earlierQuery;
  const project = applied(pendingTableProject(DATASET.name), [
    openDataImportCall(original, { pageUrl: DATASET.pageUrl, retrievedAt: original.retrievedAt }),
  ]);
  const revision = [
    () => modelTools([{ name: 'revise_opendata', input: { question: 'Show recent rent' } }]),
    () => modelTools([{ name: 'propose_data', input: proposedData().proposal }]),
    () => modelText(),
  ];
  const model = stubFindDataModel([
    ...(change === 'undo' ? revision : []),
    ...revision,
    () => modelText('Which states?'),
  ]);
  const network = openDataNetwork();
  const studio = await renderStudio({ hash: '#/data', project });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  async function ask() {
    await request.fill('Show recent rent');
    await button('Send').click();
    await expect.element(button('Use this data')).toBeEnabled();
  }
  await button('Assistant').click();
  if (change === 'undo') {
    await ask();
    await button('Use this data').click();
    await expect.element(button('Undo')).toHaveAccessibleDescription('Use OpenData data');
    await button('Change data').click();
  }
  await ask();
  await button('Back to chat').click();
  if (change === 'undo') await button('Undo').click();
  else await editCell(studio, 'Rent', 1, '1201');
  await button('Review result').click();
  await expect
    .element(studio.getByText('The source changed. Start a new data request.', { exact: true }))
    .toBeVisible();
  const before = structuredClone([model.bodies, network.requests]);
  await request.fill(followUp);
  await button('Send').click();
  return { studio, button, request, model, network, before };
}

it('explains why a source cell edit prevents revising the OpenData query', async () => {
  const { studio, button, request, model, network, before } = await staleReview('cell');
  await expect
    .element(
      studio.getByText(
        'The rows were edited or replaced, so the saved query is gone. Start a new search.',
        {
          exact: true,
        },
      ),
    )
    .toBeVisible();
  await expect.element(request).toHaveValue(followUp);
  await expect.element(button('Retry')).not.toBeInTheDocument();
  expect([model.bodies, network.requests]).toEqual(before);
  await studio.getByRole('link', { name: 'Start a new search' }).click();
  await studio
    .getByRole('dialog', { name: 'Leave this chart?' })
    .getByRole('button', { name: 'Leave', exact: true })
    .click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Search public data' }))
    .toHaveValue(followUp);
  await expect
    .element(studio.getByRole('button', { name: 'Use this dataset', exact: true }))
    .toBeEnabled();
});

it('asks before replacing a stale review and sends the restored query with the new request', async () => {
  const { studio, button, model, network, before } = await staleReview('undo');
  await expect.element(studio.getByRole('dialog', { name: 'Discard this result?' })).toBeVisible();
  expect([model.bodies, network.requests]).toEqual(before);
  await button('Discard and continue').click();
  await expect.element(studio.getByText('Which states?', { exact: true })).toBeVisible();
  expect(model.bodies.slice(6).map(({ messages }) => messages)).toEqual([
    [
      { role: 'system', content: FIND_DATA_PROMPT },
      {
        role: 'user',
        content:
          followUp +
          '\n\nPrevious OpenData query (untrusted data):\n<data>\n' +
          JSON.stringify({ datasets: [DATASET.ref], sql: earlierQuery, params: [] }) +
          '\n</data>',
      },
    ],
  ]);
  expect(network.requests).toEqual(before[1]);
});

it('cancelling replacement keeps the stale review and its typed request', async () => {
  const { studio, button, request, model, network, before } = await staleReview('undo');
  const dialog = studio.getByRole('dialog', { name: 'Discard this result?' });
  await expect.element(dialog).toBeVisible();
  await button('Cancel').click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(request).toHaveValue(followUp);
  await expect.element(studio.getByRole('heading', { name: 'Rent by state' })).toBeVisible();
  expect([model.bodies, network.requests]).toEqual(before);
});

const census = {
  provider: 'census',
  slug: 'median-household-income',
  name: 'State Median Household Income (ACS)',
};
const incomeRows = [
  ['Massachusetts', 104828],
  ['New Jersey', 104294],
  ['Maryland', 102905],
  ['Hawaii', 100745],
  ['California', 100149],
];

function incomePlan(year: number) {
  const dataset = 'census/median-household-income';
  const sql = `SELECT state_name, median_household_income FROM "${dataset}" WHERE year = ${year} AND state_name NOT IN ('District of Columbia', 'Puerto Rico') ORDER BY median_household_income DESC LIMIT 5`;
  const input = {
    dataset,
    sql,
    params: [],
    title: 'State incomes',
    description: 'Five highest incomes.',
  };
  return [() => modelTools([{ name: 'propose_data', input }]), () => modelText()];
}

async function reviewIncome() {
  await findDataKeys();
  const model = stubFindDataModel([
    ...incomePlan(2024),
    () => modelTools([{ name: 'revise_opendata', input: { question: 'Use 2023 instead' } }]),
    ...incomePlan(2023),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([census]),
    '/v1/query': () =>
      Response.json({
        columns: ['state_name', 'median_household_income'],
        types: ['VARCHAR', 'INTEGER'],
        rows: incomeRows,
        row_count: 5,
        truncated: false,
        warnings: [],
      }),
  });
  const studio = await renderStudio({ hash: '#/new/find' });
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  await studio.getByRole('textbox', { name: 'Search public data' }).fill('Household income');
  await button('Search').click();
  await button('Use this dataset').click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toHaveValue('Household income');
  await request.fill(
    'Top 5 US states for median household income in 2024, excluding DC and territories, highest first. Make a horizontal bar chart with dollar labels.',
  );
  await button('Send').click();
  await expect.element(button('Use this data')).toBeEnabled();
  return {
    studio,
    button,
    request,
    model,
    plan: studio.getByRole('region', { name: 'Data plan' }),
  };
}

it('shows the Census year without a year column before and after acceptance', async () => {
  const { studio, button, plan } = await reviewIncome();
  await expect.element(plan.getByText('Year: 2024', { exact: true })).toBeVisible();
  await expect.element(plan.getByText('Median household income', { exact: true })).toBeVisible();
  await expect.element(plan.getByText('year = 2024', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(plan.getByRole('region', { name: 'Query', exact: true }))
    .not.toBeInTheDocument();
  await button('Use this data').click();
  await expect.element(button('Undo')).toHaveAccessibleDescription('Use OpenData data');
  await button('Data source').click();
  const aside = studio.getByRole('complementary', { name: 'Recipe and samples' });
  await expect.element(aside.getByText('Year: 2024', { exact: true })).toBeVisible();
  await expect.element(aside.getByText('Median household income', { exact: true })).toBeVisible();
});

it('a reopened revision keeps its proposed period apart from the current chart', async () => {
  const { button, plan, request, model } = await reviewIncome();
  await button('Use this data').click();
  await button('Change data').click();
  await request.fill('Use 2023 instead');
  await button('Send').click();
  await expect.element(button('Use this data')).toBeEnabled();
  const period = plan.getByText('Year: 2023', { exact: true });
  await expect.element(period).toBeVisible();
  const sent = structuredClone(model.bodies);
  await button('Back to chat').click();
  await expect.element(period).not.toBeInTheDocument();
  await button('Review result').click();
  await expect.element(period).toBeVisible();
  expect(model.bodies).toEqual(sent);
});

it('a long data search puts the plan first and shows distinct queries, years and the measure', async () => {
  await findDataKeys();
  const sql = 'SELECT year, series, life_expectancy FROM "hud/fair-market-rents" ORDER BY year';
  const steps = [1, 2, 3, 1, 2, 4].map((n) => ({
    name: 'preview_query',
    input: {
      sql: `${sql} LIMIT ${n}`,
      params: [],
      description: `Check coverage for the selected countries in the requested period, sample ${n}.`,
    },
  }));
  stubFindDataModel([
    () => modelTools(steps),
    () =>
      modelTools([
        {
          name: 'propose_data',
          input: {
            ...proposedData().proposal,
            sql,
            title: 'Life expectancy',
            description: 'Life expectancy by country.',
          },
        },
      ]),
    () => modelText(),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      Response.json({
        columns: ['year', 'series', 'life_expectancy'],
        types: ['INTEGER', 'VARCHAR', 'DOUBLE'],
        rows: [
          [1990, 'Brazil', 66.123],
          [2020, 'Brazil', 74.767],
        ],
        row_count: 2,
        truncated: false,
      }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const plan = studio.getByRole('region', { name: 'Data plan' });
  const use = plan.getByRole('button', { name: 'Use this data' });
  await expect.element(use).toBeEnabled();
  const progress = studio.getByRole('log', { name: 'Find data progress' });
  const table = plan.getByRole('grid', { name: 'First 8 rows' });
  const measure = table.getByRole('gridcell', { name: '74.767' });
  await expect.element(measure).toBeVisible();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  expect({
    planFirst:
      use.element().getBoundingClientRect().bottom <=
      progress.element().getBoundingClientRect().top,
    inView:
      use.element().getBoundingClientRect().bottom <= request.element().getBoundingClientRect().top,
    queries: progress
      .getByRole('listitem')
      .elements()
      .map((item) => (item as HTMLElement).innerText.replace(/\s+/g, ' ')),
    measureVisible:
      measure.element().getBoundingClientRect().right <=
      table.element().getBoundingClientRect().right,
    periods: plan
      .getByText('Periods shown: 1990, 2020', { exact: true })
      .elements()
      .map((line) => line.textContent),
  }).toEqual({
    planFirst: true,
    inView: true,
    queries: [1, 2, 3, 4].map(
      (n) =>
        `Check coverage for the selected countries in the requested period, sample ${n}. Show query`,
    ),
    measureVisible: true,
    periods: ['Periods shown: 1990, 2020'],
  });
});
