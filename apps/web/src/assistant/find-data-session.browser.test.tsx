/** Acceptance for find-data session orchestration through real editor state, storage and locks. */
import { CANDIDATES_PROMPT, FIND_DATA_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { pendingTableProject, tableProject } from '@openstudio/core/new-chart';
import { parseProject } from '@openstudio/core/project';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  DATASET,
  FIND_REQUEST,
  findDataKeys,
  MODEL_BASE,
  modelText,
  modelTools,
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
  stubFindDataModel,
} from '../test/find-data';
import {
  discoverResponse,
  FAIR_MARKET_RENTS,
  signupRequiredResponse,
  stubOpenData,
  untilAborted,
} from '../test/opendata';
import { renderStudio } from '../test/studio';
import { buildTurnMessage } from './assistant-preview';
import { getOpenDataKey, keepOpenDataKey } from './keys/vault';

const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

function queryNetwork() {
  return stubOpenData({
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}

it('recovers from an object SQL refusal using the exact tool feedback and shows a data plan', async () => {
  await findDataKeys();
  const badSql = PREVIEW_SQL.replace('AVG(Rent)', 'AVG(missing_rent)');
  const model = stubFindDataModel([
    () =>
      modelTools([
        {
          name: 'preview_query',
          input: { sql: badSql, params: [], description: PREVIEW_STEP.sentence },
        },
      ]),
    ...proposalAnswers(),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': ({ body }) =>
      body !== null && typeof body === 'object' && 'sql' in body && body.sql === badSql
        ? Response.json(
            {
              detail: {
                message: 'Binder Error: column "missing_rent" not found',
                code: 'SQL_EXECUTION_ERROR',
                errors: ['Candidate binding: "Rent"'],
                hint: 'Check column names.',
              },
            },
            { status: 400 },
          )
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const plan = panel.getByRole('region', { name: 'Data plan' });
  await expect.element(plan.getByRole('button', { name: 'Use this data' })).toBeEnabled();
  expect(model.bodies[1].messages.filter(({ role }) => role === 'tool')).toEqual([
    {
      role: 'tool',
      tool_call_id: 'call-0',
      content:
        'preview_query failed: Binder Error: column "missing_rent" not found. Candidate binding: "Rent". Check column names.' +
        REFUSAL_WARNING,
    },
  ]);
  await expect.element(plan.getByRole('heading', { name: 'Rent by state' })).toBeVisible();
  expect(
    plan
      .getByRole('grid', { name: 'First 8 rows' })
      .getByRole('row')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual([RESULT.columns.join(''), ...RESULT.rows.slice(0, 8).map((row) => row.join(''))]);
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
});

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

it('shows the last composed refusal in Details when two previews repeat the same SQL error', async () => {
  await findDataKeys();
  stubFindDataModel([
    ...Array.from({ length: 2 }, () => proposalAnswers()[0]),
    ...proposalAnswers(),
  ]);
  let retry = false;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      !retry
        ? Response.json(
            {
              detail: {
                message: 'Binder Error: column "year" not found',
                code: 'SQL_EXECUTION_ERROR',
                hint: 'Check column names.',
              },
            },
            { status: 400 },
          )
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const notice = panel.getByRole('alert');
  await expect.element(notice.getByRole('button', { name: 'Details', exact: true })).toBeVisible();
  await notice.getByRole('button', { name: 'Details', exact: true }).click();
  await expect
    .poll(() => notice.element().textContent)
    .toBe(
      'The data search kept failing. Try a different question or dataset.DetailsBinder Error: column "year" not found. Check column names.Retry',
    );
  await expect.element(panel.getByRole('region', { name: 'Data plan' })).not.toBeInTheDocument();
  retry = true;
  await notice.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect.element(panel.getByRole('button', { name: 'Use this data' })).toBeEnabled();
  await expect.element(notice).not.toBeInTheDocument();
});
async function planReady(studio: Awaited<ReturnType<typeof renderFindDataSession>>) {
  await expect
    .poll(() => studio.read().session.view().findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  await expect.poll(() => studio.read().session.view().findData?.running).toBe(false);
}

it('opens the assistant when a dataset card opens its new chart with the history flag', async () => {
  await findDataKeys({ openData: false, model: false });
  const model = stubFindDataModel([]);
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await renderStudio({ hash: '#/new/find', viewport: { width: 1440, height: 900 } });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Assistant', exact: true }))
    .toBeVisible();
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
  await studio.read().session.connectOpenData(OD_KEY, false);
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

it('consumes only the find-data flag and does not rerun on reopening or opening later without it', async () => {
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
    proposal: {
      ...expected,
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
      retrievedAt: expect.any(String),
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
  expect(studio.read().session.view().transcript.entries).toEqual([]);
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

it.each([
  [
    '401',
    () => Response.json({ detail: 'The key expired.' }, { status: 401 }),
    OPENDATA_EXPIRED_COPY,
    false,
  ],
  [
    'signup_required',
    () => signupRequiredResponse('https://tryopendata.ai/sign-up'),
    'Free searches used. Create an account to continue.',
    true,
  ],
])('ends a reply on OpenData %s and preserves exactly the appropriate key state', async (_name, response, error, keepsKey) => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  stubOpenData({ '/v1/query': response });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect
    .poll(() => studio.read().session.view().findData)
    .toEqual({
      request: FIND_REQUEST,
      steps: [PREVIEW_STEP],
      running: false,
      needs: 'opendata',
      error,
    });
  expect(await getOpenDataKey()).toEqual(
    keepsKey ? { key: OD_KEY, label: expect.any(String), remembered: false } : null,
  );
  expect(model.bodies.map(({ messages }) => messages)).toEqual([
    [
      { role: 'system', content: FIND_DATA_PROMPT },
      { role: 'user', content: expect.stringContaining(QUESTION) },
    ],
  ]);
  expect(studio.read().editor.state.history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

it('Stop aborts an in-flight tool request and leaves the pending chart untouched', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/query': (_request, next) => {
      signal = next;
      return untilAborted(next);
    },
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => signal !== undefined).toBe(true);
  studio.read().session.stop();
  await expect.poll(() => signal?.aborted).toBe(true);
  await expect.poll(() => studio.read().session.view().findData?.running).toBe(false);
  expect(studio.read().session.view().findData?.proposal).toBeUndefined();
  expect(studio.read().editor.state.history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

it('switching charts aborts a pending tool and cannot import its late result into either chart', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/query': (_request, next) => {
      signal = next;
      return untilAborted(next);
    },
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => signal !== undefined).toBe(true);
  const next = pendingTableProject('Another chart');
  await studio.switchChart(next);
  await expect.poll(() => signal?.aborted).toBe(true);
  expect(studio.read().session.view().findData).toBeUndefined();
  expect(studio.read().editor.state.history).toEqual({ past: [], present: next, future: [] });
  const stored = await studio.store.get(studio.id);
  if (!stored) throw new Error('Expected the original chart to remain stored.');
  expect(parseProject(stored.body)).toEqual(studio.project);
});

it('a viewer never starts a pending reply, including after connecting both services', async () => {
  await findDataKeys({ model: false });
  const model = stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  await expect.poll(() => studio.read().session.view().findData?.needs).toBe('model');
  await holdChartLock(studio.id, true);
  await expect.poll(() => studio.read().view.readOnly).toBe(true);
  await studio.read().session.connect({
    provider: 'custom',
    key: 'model-test-key',
    baseUrl: MODEL_BASE,
    model: 'test-model',
    remember: false,
  });
  await expect
    .poll(() => studio.read().view.findData)
    .toEqual({
      request: FIND_REQUEST,
      steps: [],
      running: false,
      needs: 'send',
    });
  expect(model.bodies).toEqual([]);
  expect(studio.read().session.view().running).toBe(false);
  expect(studio.read().session.view().findData?.running).toBe(false);
  expect(studio.read().editor.state.history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

it('losing the chart lock during a tool aborts the run without applying a proposal', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/query': (_request, next) => {
      signal = next;
      return untilAborted(next);
    },
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => signal !== undefined).toBe(true);
  await holdChartLock(studio.id, true);
  await expect.poll(() => signal?.aborted).toBe(true);
  await expect.poll(() => studio.read().session.view().findData?.running).toBe(false);
  expect(studio.read().session.view().findData?.proposal).toBeUndefined();
  expect(studio.read().editor.state.history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

it('shows the editor import refusal without applying rows or starting candidates', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  // The real editor's viewer refusal is an import refusal that needs no fake operation.
  await holdChartLock(studio.id, true);
  await expect.poll(() => studio.read().view.readOnly).toBe(true);
  const before = studio.read().editor.state.history;
  expect(await studio.read().session.useProposal()).toBe(false);
  expect(studio.read().session.view().findData?.error).toBe(
    'This chart is open in another tab. Take over to edit here.',
  );
  expect(studio.read().editor.commandDeps.getState().history).toEqual(before);
  expect(studio.read().session.view().candidates).toBeUndefined();
  expect(model.bodies).toHaveLength(3);
});

it.each([
  {
    name: 'refusal',
    answers: () => [() => endingResponse({ refusal: 'Cannot answer that.' }, 'stop')],
    error: 'The model declined this data request. Try rephrasing your question.',
  },
  {
    name: 'repeated query failure',
    answers: () => Array.from({ length: 3 }, () => proposalAnswers()[0]),
    error: 'The data search kept failing. Try a different question or dataset.',
  },
  {
    name: 'tool limit',
    answers: () => [
      () =>
        modelTools(
          Array.from({ length: 17 }, () => ({
            name: 'describe_dataset',
            input: { dataset: DATASET.ref },
          })),
        ),
    ],
    error:
      'Stopped after 16 searches and data checks, the most one request can make. Try a narrower question.',
  },
  {
    name: 'round limit',
    answers: () =>
      Array.from(
        { length: 12 },
        () => () => modelTools([{ name: 'describe_dataset', input: { dataset: DATASET.ref } }]),
      ),
    error:
      'Stopped after 12 rounds with the model, the most one data request can take. Try a narrower question.',
  },
  {
    name: 'answer length limit',
    answers: () => [() => endingResponse({}, 'length')],
    error:
      'Stopped because the model’s answer reached the 4096-token limit. Try a narrower question.',
  },
  {
    name: 'context length error',
    answers: () => [
      () =>
        Response.json(
          {
            error: { message: 'maximum context length exceeded', code: 'context_length_exceeded' },
          },
          { status: 400 },
        ),
    ],
    error:
      'This data request is too large for the model. Try a narrower question or a larger model.',
  },
])('uses data-search copy for a $name ending', async ({ answers, error }) => {
  await findDataKeys();
  stubFindDataModel(answers());
  stubOpenData({
    '/v1/query': () =>
      Response.json({ detail: 'Binder Error: private tool diagnostic' }, { status: 400 }),
    '/v1/datasets/hud/fair-market-rents/meta': () => Response.json({ columns: [] }),
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.error).toBe(error);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  expect(studio.read().view.transcript.entries).toEqual([]);
  expect(studio.read().editor.commandDeps.getState().history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

function endingResponse(delta: Record<string, unknown>, finish: string) {
  return sseResponse(
    [
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', ...delta }, finish_reason: null }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: finish }] })}\n\n`,
      'data: [DONE]\n\n',
    ],
    200,
  );
}

it('keeps the earlier plan usable while a revision runs and after the provider refuses it', async () => {
  await findDataKeys();
  const held = Promise.withResolvers<Response>();
  stubFindDataModel([...proposalAnswers(), () => held.promise, () => modelText()]);
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const earlier = studio.read().view.findData?.proposal;
  studio.read().session.reviseProposal('Only use 2025');
  await expect.poll(() => studio.read().view.findData?.running).toBe(true);
  expect(studio.read().view.findData?.proposal).toEqual(earlier);
  held.resolve(Response.json({ error: { message: 'Invalid request' } }, { status: 400 }));
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  expect(studio.read().view.findData?.proposal).toEqual(earlier);
  expect(await studio.read().session.useProposal()).toBe(true);
  expect(studio.read().view.candidates).toBeUndefined();
  expect(studio.read().editor.commandDeps.getState().history.past).toEqual([
    { project: studio.project, label: 'Use OpenData data' },
  ]);
});

it('shows expiry even if the browser refuses to delete the rejected key, then restarts with fresh steps', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers().slice(0, 1), ...proposalAnswers()]);
  let rejected = true;
  const storage = vi.spyOn(IDBObjectStore.prototype, 'delete');
  stubOpenData({
    '/v1/query': () => {
      if (rejected) {
        storage.mockImplementation(() => {
          throw new DOMException('Deletion disabled', 'SecurityError');
        });
        return Response.json({ detail: 'Expired key' }, { status: 401 });
      }
      return Response.json({ ...RESULT, row_count: RESULT.rowCount });
    },
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    storage.mockRestore();
    log.mockRestore();
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.error).toBe(OPENDATA_EXPIRED_COPY);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  expect(studio.read().view.findData?.needs).toBe('opendata');
  expect(log.mock.calls).toEqual([
    [
      'Could not remove the rejected OpenData key.',
      { tool: 'preview_query', errorClass: 'KeyStorageError' },
    ],
  ]);
  storage.mockRestore();
  expect(await getOpenDataKey()).toBeNull();
  // An ended run has no revision conversation; an isolated revision must be refused.
  studio.read().session.reviseProposal('Only use 2025');
  expect(studio.read().view.findData?.running).toBe(false);
  rejected = false;
  await studio.read().session.connectOpenData(OD_KEY, false);
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(studio.read().view.findData?.steps).toEqual([PREVIEW_STEP, PROPOSAL_STEP]);
  expect(model.bodies[1].messages).toEqual([
    { role: 'system', content: FIND_DATA_PROMPT },
    { role: 'user', content: expect.stringContaining(QUESTION) },
  ]);
});

it('waits for Send after the author takes ownership back', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession({ flagged: false });
  await holdChartLock(studio.id, true);
  await expect.poll(() => studio.read().view.readOnly).toBe(true);
  studio.read().session.findData(FIND_REQUEST);
  await expect.poll(() => studio.read().view.findData?.needs).toBe('send');
  expect(studio.read().view.readOnly).toBe(true);
  expect(studio.read().view.findData).toEqual({
    request: FIND_REQUEST,
    steps: [],
    running: false,
    needs: 'send',
  });
  expect(model.bodies).toEqual([]);
  await studio.read().editor.takeOver();
  const composer = studio.getByRole('region', { name: 'Assistant request', exact: true });
  await expect
    .element(composer.getByRole('textbox', { name: 'Request', exact: true }))
    .toHaveValue(QUESTION);
  await expect.element(composer.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
  expect(model.bodies).toEqual([]);
  await composer.getByRole('button', { name: 'Send', exact: true }).click();
  await planReady(studio);
  expect(studio.read().view.readOnly).toBe(false);
});

it('keeps a data plan when the saved chart changes outside the editor', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await planReady(studio);
  const plan = studio.read().view.findData;
  const requests = structuredClone(model.bodies);
  const base = studio.read().editor.commandDeps.getState().history.present;
  const updated = {
    ...base,
    spec: { ...base.spec, chrome: { ...base.spec.chrome, subtitle: 'From the chart file' } },
  };
  studio.read().editor.dispatch({ type: 'outsideChartChanged', base, project: updated });
  await expect.poll(() => studio.read().editor.state.history.present).toEqual(updated);
  expect(studio.read().view.findData).toEqual(plan);
  expect(model.bodies).toEqual(requests);
});

it('a composer send during the vault read owns the only active reply', async () => {
  await findDataKeys();
  let editSignal: AbortSignal | undefined;
  const model = stubFindDataModel([
    (_body, signal) => {
      editSignal = signal;
      return untilAborted(signal);
    },
    () => modelText('An overlapping search'),
  ]);
  const studio = await renderFindDataSession({ flagged: false });
  studio.read().session.findData(FIND_REQUEST);
  studio.read().session.send('Explain this chart');
  await expect.poll(() => editSignal !== undefined).toBe(true);
  expect(model.bodies.map(({ messages }) => messages[0].content)).toEqual([SYSTEM_PROMPT]);
  expect(studio.read().view.findData?.running).toBe(false);
  studio.read().session.stop();
  await expect.poll(() => editSignal?.aborted).toBe(true);
  await expect.poll(() => studio.read().view.running).toBe(false);
});

it('starts the accepted plan in a new record version after earlier edit requests', async () => {
  await findDataKeys();
  stubFindDataModel([
    () => modelText('Earlier explanation'),
    ...proposalAnswers(),
    () => modelText(),
  ]);
  queryNetwork();
  const studio = await renderFindDataSession({ flagged: false });
  studio.read().session.send('Explain this chart', { selected: 'title' });
  await expect.poll(() => studio.read().view.running).toBe(false);
  const version = studio.read().view.recordVersion;
  studio.read().session.findData(FIND_REQUEST);
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(await studio.read().session.useProposal()).toBe(true);
  expect(studio.read().view.candidates).toBeUndefined();
  expect(studio.read().view.recordVersion).toBe(version + 1);
  expect(studio.read().view.transcript.entries).toEqual([]);
});

it('shows search-specific copy when the author stops a pending query', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  let signal: AbortSignal | undefined;
  stubOpenData({
    '/v1/query': (_request, next) => {
      signal = next;
      return untilAborted(next);
    },
  });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => signal !== undefined).toBe(true);
  studio.read().session.stop();
  await expect.poll(() => studio.read().view.findData?.error).toBe('Stopped searching for data.');
  expect(signal?.aborted).toBe(true);
  expect(studio.read().view.findData?.proposal).toBeUndefined();
  expect(studio.read().editor.commandDeps.getState().history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

it('refuses an isolated revision after the previous find-data conversation ended', async () => {
  await findDataKeys();
  const model = stubFindDataModel([proposalAnswers()[0], (_body, signal) => untilAborted(signal)]);
  stubOpenData({ '/v1/query': () => Response.json({ detail: 'Expired key' }, { status: 401 }) });
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.error).toBe(OPENDATA_EXPIRED_COPY);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  await keepOpenDataKey(OD_KEY, { remember: false });
  const previous = structuredClone(studio.read().view.findData);
  studio.read().session.reviseProposal('Only use 2025');
  await getOpenDataKey();
  expect(studio.read().session.view().findData).toEqual(previous);
  expect(model.bodies.map(({ messages }) => messages)).toEqual([
    [
      { role: 'system', content: FIND_DATA_PROMPT },
      { role: 'user', content: expect.stringContaining(QUESTION) },
    ],
  ]);
});

it('reports an unexpected import failure without logging its private error contents', async () => {
  await findDataKeys();
  stubFindDataModel([() => modelTools([{ name: 'propose_data', input: proposedData().proposal }])]);
  stubOpenData({
    '/v1/query': () => {
      const random = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
        throw new TypeError('Private response contents');
      });
      onTestFinished(() => random.mockRestore());
      return Response.json({ ...RESULT, row_count: RESULT.rowCount });
    },
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  await expect
    .poll(() => studio.read().view.findData?.error)
    .toBe('The assistant stopped unexpectedly. Your chart is as it was before this reply.');
  expect(log.mock.calls).toEqual([
    ['Finding OpenData failed unexpectedly.', { provider: 'custom', errorClass: 'TypeError' }],
  ]);
  expect(studio.read().view.findData?.proposal).toBeUndefined();
  expect(studio.read().editor.commandDeps.getState().history).toEqual({
    past: [],
    present: studio.project,
    future: [],
  });
});

it('reports a failed OpenData connection without logging key or encryption details', async () => {
  await findDataKeys({ openData: false });
  const studio = await renderFindDataSession();
  await expect.poll(() => studio.read().view.findData?.needs).toBe('opendata');
  const encryption = vi
    .spyOn(crypto.subtle, 'encrypt')
    .mockRejectedValue(new TypeError('Private key contents'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    encryption.mockRestore();
    log.mockRestore();
  });
  await studio.read().session.connectOpenData(OD_KEY, true);
  expect(studio.read().session.view().findData?.error).toBe(
    'The assistant stopped unexpectedly. Your chart is as it was before this reply.',
  );
  expect(log.mock.calls).toEqual([
    ['OpenData connect failed unexpectedly.', { provider: 'opendata', errorClass: 'TypeError' }],
  ]);
  expect(await getOpenDataKey()).toBeNull();
});

it('links an unlisted proposed dataset through the shared OpenData dataset URL', async () => {
  await findDataKeys();
  const dataset = 'census/household-income';
  const proposal = {
    ...proposedData().proposal,
    dataset,
    sql: `SELECT State, Rent FROM "${dataset}"`,
  };
  stubFindDataModel([
    () => modelTools([{ name: 'propose_data', input: proposal }]),
    () => modelText(),
    () => modelText(),
  ]);
  queryNetwork();
  const studio = await renderFindDataSession();
  await sendSessionFindData(studio);
  await expect.poll(() => studio.read().view.findData?.proposal?.proposal).toEqual(proposal);
  await expect.poll(() => studio.read().view.findData?.running).toBe(false);
  expect(studio.read().view.findData?.proposal?.dataset).toBeUndefined();
  expect(await studio.read().session.useProposal()).toBe(true);
  expect(studio.read().view.candidates).toBeUndefined();
  const after = studio.read().editor.commandDeps.getState().history;
  expect(after.present.dataOrigin).toEqual({
    kind: 'opendata',
    title: proposal.title,
    datasets: [dataset],
    sql: proposal.sql,
    params: [],
    retrievedAt: expect.any(String),
    url: 'https://tryopendata.ai/datasets/census/household-income',
  });
  expect(after.present.spec.chrome?.source).toEqual({
    text: 'CENSUS',
    href: 'https://tryopendata.ai/datasets/census/household-income',
  });
  expect(after.past).toEqual([{ project: studio.project, label: 'Use OpenData data' }]);
});
