/** Exercises how a find-data reply ends: OpenData and provider errors, Stop, chart switches, the chart lock and import refusals. */

import { FIND_DATA_PROMPT } from '@openstudio/assistant/loop';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { parseProject } from '@openstudio/core/project';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  FIND_REQUEST,
  findDataKeys,
  OD_KEY,
  PREVIEW_STEP,
  PROPOSAL_STEP,
  proposalAnswers,
  QUESTION,
  RESULT,
  renderFindDataSession,
  sendSessionFindData,
} from '../test/find-data';
import { MODEL_BASE, modelText, stubFindDataModel } from '../test/network/models';
import { signupRequiredResponse, stubOpenData, untilAborted } from '../test/opendata';
import { pasteSessionKey } from '../test/opendata-connect';
import { findDataEndingCopy } from './assistant-copy';
import { planReady, queryNetwork } from './find-data-session.test-support';
import { getOpenDataKey } from './keys/vault';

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

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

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
])(
  'ends a reply on OpenData %s and preserves exactly the appropriate key state',
  async (_name, response, error, keepsKey) => {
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
  },
);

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

// Reaching 600 calls or 200 rounds through the panel would take hundreds of OpenData requests;
// the loop tests drive those limits, and this pins the sentences the panel shows for them.
it('names the shared tool-call and round limits in data-search copy', () => {
  expect(findDataEndingCopy({ kind: 'limit', which: 'toolCalls' }, 'openrouter')).toBe(
    'Stopped after 600 searches and data checks, the most one request can make. Try a narrower question.',
  );
  expect(findDataEndingCopy({ kind: 'limit', which: 'turns' }, 'openrouter')).toBe(
    'Stopped after 200 rounds with the model, the most one data request can take. Try a narrower question.',
  );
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
    name: 'answer length limit',
    answers: () => [() => endingResponse({}, 'length')],
    error: 'The model reached its answer length limit. Try a narrower question.',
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
  await pasteSessionKey(studio.read().session);
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(studio.read().view.findData?.steps).toEqual([PREVIEW_STEP, PROPOSAL_STEP]);
  expect(model.bodies[1].messages).toEqual([
    { role: 'system', content: FIND_DATA_PROMPT },
    { role: 'user', content: expect.stringContaining(QUESTION) },
  ]);
});

it.each(['resend', 'Retry'])(
  'keeps one failed follow-up on %s with its original review history',
  async (action) => {
    await findDataKeys();
    const model = stubFindDataModel([
      ...proposalAnswers(),
      () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
      () => modelText('Updated.'),
    ]);
    queryNetwork();
    const studio = await renderFindDataSession();
    await sendSessionFindData(studio);
    await planReady(studio);
    const { session } = studio.read();
    const followUp = 'Only use 2025';
    session.reviseProposal(followUp);
    await expect.poll(() => session.view().findData?.error).toBeDefined();
    await expect.poll(() => session.view().running).toBe(false);
    const failed = model.bodies.at(-1);
    expect(failed?.messages.at(-1)).toEqual({ role: 'user', content: followUp });
    if (action === 'Retry') session.retryFindData();
    else session.reviseProposal(followUp);
    await expect.poll(() => session.view().findData?.reply).toBe('Updated.');
    await expect.poll(() => session.view().running).toBe(false);
    expect(model.bodies.slice(3)).toEqual([failed, failed]);
    expect(session.view().findData?.request.brief).toEqual([QUESTION, followUp]);
  },
);
