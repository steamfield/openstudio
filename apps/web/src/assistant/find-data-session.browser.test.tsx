/** Acceptance for find-data session orchestration through real editor state, storage and locks. */
import { CANDIDATES_PROMPT, FIND_DATA_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { pendingTableProject, tableProject } from '@openstudio/core/new-chart';
import { parseProject } from '@openstudio/core/project';
import { beforeAll, expect, it } from 'vitest';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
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
import { getOpenDataKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

function queryNetwork() {
  return stubOpenData({
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}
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
  const studio = await renderStudio({ hash: '#/new', viewport: { width: 1440, height: 900 } });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio
    .getByRole('button', { name: 'Build a chart with the assistant', exact: true })
    .click();
  await expect
    .element(studio.getByRole('region', { name: 'Assistant', exact: true }))
    .toBeVisible();
  expect(model.bodies).toEqual([]);
});

it('requests OpenData before the model and automatically resumes the original question after both connect', async () => {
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

it('accepts already fetched rows once, records one undo step and starts fresh candidates without preview rows', async () => {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('No further changes.')]);
  const network = queryNetwork();
  const studio = await renderFindDataSession();
  await planReady(studio);
  const proposed = studio.read().session.view().findData?.proposal;
  if (!proposed) throw new Error('Expected the data plan before accepting it.');
  // A stored rows-on setting must not leak previews into the new candidates conversation.
  studio.read().session.setSendRows(true);
  expect(await studio.read().session.useProposal()).toBe(true);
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
  studio.read().session.findData(FIND_REQUEST);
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
