/** Exercises the find-data session's tool steps, proposal, accepting rows and revising the plan. */

import { CANDIDATES_PROMPT, FIND_DATA_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { pendingTableProject, tableProject } from '@openstudio/core/new-chart';
import { beforeAll, expect, it } from 'vitest';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import {
  buildFindDataChart,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  OD_KEY,
  PREVIEW_SQL,
  PREVIEW_STEP,
  PROPOSAL_STEP,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  renderFindDataSession,
  SQL,
  sendFindData,
  sendSessionFindData,
} from '../test/find-data';
import { MODEL_BASE, modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { pasteSessionKey } from '../test/opendata-connect';
import { renderStudio } from '../test/studio';
import { buildTurnMessage } from './assistant-preview';
import { planReady, queryNetwork } from './find-data-session.test-support';

const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

it('recovers from three different structured SQL refusals and shows the data plan', async () => {
  await findDataKeys();
  const columns = ['rent', 'state', 'year'];
  const queries = columns.map((column) =>
    PREVIEW_SQL.replace('AVG(Rent)', `AVG(missing_${column})`),
  );
  const model = stubFindDataModel([
    ...queries.map(
      (sql) => () =>
        modelTools([
          { name: 'preview_query', input: { sql, params: [], description: PREVIEW_STEP.sentence } },
        ]),
    ),
    ...proposalAnswers(),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': ({ body }) => {
      const index =
        body !== null && typeof body === 'object' && 'sql' in body
          ? queries.indexOf(String(body.sql))
          : -1;
      return index >= 0
        ? Response.json(
            {
              detail: {
                message: `Binder Error: column "missing_${columns[index]}" not found`,
                code: 'SQL_EXECUTION_ERROR',
                errors: ['Candidate binding: "Rent"'],
                hint: 'Check column names.',
              },
            },
            { status: 400 },
          )
        : Response.json({ ...RESULT, row_count: RESULT.rowCount });
    },
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const plan = panel.getByRole('region', { name: 'Data plan' });
  await expect.element(plan.getByRole('button', { name: 'Use this data' })).toBeEnabled();
  for (let i = 0; i < queries.length; i++) {
    expect(model.bodies[i + 1].messages.filter(({ role }) => role === 'tool')).toEqual(
      columns.slice(0, i + 1).map((column) => ({
        role: 'tool',
        tool_call_id: 'call-0',
        content: `preview_query failed: Binder Error: column "missing_${column}" not found. Candidate binding: "Rent". Check column names.${REFUSAL_WARNING}`,
      })),
    );
  }
  await expect.element(plan.getByRole('heading', { name: 'Rent by state' })).toBeVisible();
  expect(
    plan
      .getByRole('grid', { name: 'First 8 rows' })
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([RESULT.columns.join(''), ...RESULT.rows.slice(0, 8).map((row) => row.join(''))]);
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
});

it('opens the assistant directly without flashing recovery actions on a new dataset', async () => {
  await findDataKeys({ openData: false, model: false });
  const model = stubFindDataModel([]);
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await renderStudio({ hash: '#/new/find', viewport: { width: 1440, height: 900 } });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  const recovery = new Set<string>();
  const watch = new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) {
        for (const action of ['Resume search', 'Discard search']) {
          if (node.textContent?.includes(action)) recovery.add(action);
        }
      }
    }
  });
  watch.observe(document.body, { childList: true, subtree: true });
  try {
    await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
    await expect
      .element(studio.getByRole('region', { name: 'Assistant', exact: true }))
      .toBeVisible();
  } finally {
    watch.disconnect();
  }
  expect([...recovery]).toEqual([]);
  expect(model.bodies).toEqual([]);
});

it('requests OpenData before the model and waits for Send with the original question after both connect', async () => {
  await findDataKeys({ openData: false, model: false });
  const model = stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  await expect
    .poll(() => studio.read().session.view().findData)
    .toEqual({
      request: FIND_REQUEST,
      steps: [],
      running: false,
      needs: 'opendata',
    });
  expect(model.bodies).toEqual([]);
  await pasteSessionKey(studio.read().session);
  await expect
    .poll(() => studio.read().session.view().findData)
    .toEqual({
      request: FIND_REQUEST,
      steps: [],
      running: false,
      needs: 'model',
    });
  expect(model.bodies).toEqual([]);
  await studio.read().session.connect({
    provider: 'custom',
    key: 'model-test-key',
    baseUrl: MODEL_BASE,
    model: 'test-model',
    remember: false,
  });
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(model.bodies[0].messages).toEqual([
    { role: 'system', content: FIND_DATA_PROMPT },
    { role: 'user', content: expect.stringContaining(QUESTION) },
  ]);
  expect(model.bodies[0].messages[1].content).toContain(DATASET.ref);
  expect(model.bodies[0].messages[1].content).toContain(DATASET.name);
  expect(JSON.stringify(model.bodies)).not.toContain(OD_KEY);
  expect(studio.read().session.view().transcript.entries).toEqual([]);
});

it('keeps unrelated navigation state and only opens the search once', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(history.state).toEqual({ unrelated: 'preserved' });
  const requests = structuredClone(model.bodies);
  await studio.reopen();
  expect(studio.read().session.view().findData).toBeUndefined();
  expect(model.bodies).toEqual(requests);
  await studio.switchChart(pendingTableProject('Another empty chart'));
  expect(studio.read().session.view().findData).toBeUndefined();
  expect(model.bodies).toEqual(requests);
});

it('reports ordered tool steps with SQL attached only to query steps and a full proposal', async () => {
  await findDataKeys();
  stubFindDataModel([
    () => modelTools([{ name: 'find_datasets', input: { queries: [QUESTION] } }]),
    () => modelTools([{ name: 'describe_dataset', input: { dataset: DATASET.ref } }]),
    ...proposalAnswers(),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/datasets/hud/fair-market-rents/meta': () => Response.json({ columns: DATASET.columns }),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const expected = proposedData();
  expect(studio.read().session.view().findData).toEqual({
    request: FIND_REQUEST,
    steps: [
      { sentence: `Searching OpenData for “${QUESTION}”` },
      { sentence: expect.stringMatching(/\S/) },
      PREVIEW_STEP,
      PROPOSAL_STEP,
    ],
    running: false,
    visibility: 'open',
    checking: false,
    review: {
      status: 'current',
      options: [
        {
          route: 'direct',
          calls: [{ name: 'data.importOpenData', input: expect.any(Object) }],
          signature: expect.any(String),
          preview: expect.any(String),
          keeps: ['Keeps the title'],
          changes: [],
          notices: [],
          removes: false,
        },
      ],
    },
    proposal: {
      ...expected,
      retrievedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      imported: {
        ...expected.imported,
        rows: expected.imported.rows.map((row) => ({
          ...row,
          [expected.imported.key]: expect.any(String),
        })),
      },
    },
  });
  expect(studio.read().session.view().findData?.steps).toStrictEqual([
    { sentence: `Searching OpenData for “${QUESTION}”` },
    { sentence: expect.stringMatching(/\S/) },
    PREVIEW_STEP,
    PROPOSAL_STEP,
  ]);
  expect(studio.read().editor.state.history.present).toEqual(studio.project);
});

it('accepts already fetched rows once, records one undo step and waits before fresh candidates without preview rows', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('No further changes.')]);
  const network = queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const proposed = studio.read().session.view().findData?.proposal;
  if (!proposed) throw new Error('Expected the data plan before accepting it.');
  // A stored rows-on setting must not leak previews into the new candidates conversation.
  studio.read().session.setSendRows(true);
  expect(await studio.read().session.useProposal()).toBe(true);
  expect(studio.read().session.view().candidates).toBeUndefined();
  studio.read().session.suggestCharts(QUESTION);
  await expect.poll(() => studio.read().session.view().candidates?.running).toBe(false);
  const after = studio.read().editor.commandDeps.getState().history;
  const replaced = tableProject(proposed.imported);
  expect(after.present).toEqual({
    ...replaced,
    dataOrigin: {
      kind: 'opendata',
      title: proposed.proposal.title,
      datasets: [DATASET.ref],
      sql: SQL,
      params: [],
      retrievedAt: proposed.retrievedAt,
      url: DATASET.pageUrl,
    },
    spec: {
      ...replaced.spec,
      chrome: {
        ...replaced.spec.chrome,
        title: studio.project.spec.chrome?.title,
        source: { text: DATASET.agency, href: DATASET.pageUrl },
      },
    },
  });
  expect(Number.isNaN(Date.parse(after.present.dataOrigin?.retrievedAt ?? ''))).toBe(false);
  expect(after.past).toEqual([{ project: studio.project, label: 'Use OpenData data' }]);
  expect(after.future).toEqual([]);
  expect(network.requests.map(({ headers }) => headers.authorization)).toEqual([
    `Bearer ${OD_KEY}`,
    `Bearer ${OD_KEY}`,
  ]);
  expect(network.requests.map(({ body }) => body)).toEqual([
    { sql: PREVIEW_SQL, params: [], row_limit: 50, response_format: 'columnar' },
    { sql: SQL, params: [], row_limit: 10000, response_format: 'columnar' },
  ]);
  expect(model.bodies.at(-1)?.messages).toEqual([
    { role: 'system', content: `${SYSTEM_PROMPT}\n\n${CANDIDATES_PROMPT}` },
    { role: 'user', content: buildTurnMessage(after.present, false, QUESTION).text },
  ]);
  expect(studio.read().session.view().candidates?.request).toBe(QUESTION);
  expect(studio.read().session.view().transcript.entries).toEqual([
    { id: expect.any(String), role: 'divider', text: 'Data changed: 0 rows to 9 rows.' },
  ]);
  studio.read().editor.undo();
  expect(studio.read().editor.commandDeps.getState().history.present).toEqual(studio.project);
  expect(studio.read().editor.commandDeps.getState().history.present.dataOrigin).toBeUndefined();
});

it('revises in the same find-data conversation and replaces the proposal', async () => {
  await findDataKeys();
  const revised = {
    ...proposedData().proposal,
    title: 'Rent in 2025',
    sql: 'SELECT State, Rent FROM "hud/fair-market-rents" WHERE Year = 2025',
    description: 'Only rents in 2025.',
  };
  const model = stubFindDataModel([
    ...proposalAnswers(),
    () => modelTools([{ name: 'propose_data', input: revised }]),
    () => modelText(),
  ]);
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const previousConversation = model.bodies[2].messages;
  studio.read().session.reviseProposal('Only use 2025');
  await expect
    .poll(() => studio.read().session.view().findData?.proposal?.proposal)
    .toEqual(revised);
  const continuation = model.bodies[3].messages;
  expect(continuation.slice(0, previousConversation.length)).toEqual(previousConversation);
  expect(continuation.at(-1)).toEqual({ role: 'user', content: 'Only use 2025' });
  expect(studio.read().editor.state.history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});
