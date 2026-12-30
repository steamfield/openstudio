/** Exercises who owns a find-data reply and plan: taking over, outside changes, version records, logging and dataset links. */

import { FIND_DATA_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { StoreFolderChangedError } from '@openstudio/library/errors';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { editorOver } from '../charts/geography-editor.test-support';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import { openSessionOwner } from '../opendata/pending-owner';
import { openStore } from '../store/open-store';
import { createServedToken } from '../store/served-token';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import {
  buildFindDataChart,
  FIND_REQUEST,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  proposedData,
  QUESTION,
  RESULT,
  renderFindDataSession,
  sendSessionFindData,
} from '../test/find-data';
import { accountsServer } from '../test/local-server';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData, untilAborted } from '../test/opendata';
import { enableAssistant, textFrames } from '../test/organization-assistant';
import { createAssistantSession } from './assistant-session';
import { planReady, queryNetwork } from './find-data-session.test-support';
import { getOpenDataKey, keepOpenDataKey } from './keys/vault';
import { createOrganizationTransport } from './organization';
import { CHAT, policy } from './organization.test-support';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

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
  await expect
    .poll(() => studio.read().view.findData)
    .toEqual({
      ...plan,
      review: {
        ...plan?.review,
        status: 'stale',
        reason: 'The chart changed. Check this result again.',
        recheck: true,
      },
    });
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

it('keeps earlier edit requests across acceptance without replaying provider history', async () => {
  await findDataKeys();
  const model = stubFindDataModel([
    () => modelText('Earlier explanation'),
    ...proposalAnswers(),
    () => modelText(),
  ]);
  queryNetwork();
  const studio = await renderFindDataSession({ flagged: false });
  studio.read().session.send('Explain this chart', { selected: 'chrome:title' });
  await expect.poll(() => studio.read().view.running).toBe(false);
  const version = studio.read().view.recordVersion;
  studio.read().session.findData(FIND_REQUEST);
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(await studio.read().session.useProposal()).toBe(true);
  expect(studio.read().view.candidates).toBeUndefined();
  const { session } = studio.read();
  expect(session.view().recordVersion).toBe(version);
  expect(session.view().transcript.entries.map(({ id, ...entry }) => entry)).toEqual([
    { role: 'you', text: 'Explain this chart', context: 'chrome:title' },
    { role: 'assistant', text: 'Earlier explanation', status: 'done', changes: [] },
    { role: 'divider', text: 'Data changed: 0 rows to 9 rows.' },
  ]);
  session.send('What changed?');
  await expect.poll(() => session.view().running).toBe(false);
  expect(model.bodies[4].messages.map(({ role }) => role)).toEqual(['system', 'user']);
  expect(JSON.stringify(model.bodies[4])).not.toContain('Earlier explanation');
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
  // Opening the session lists the custom model's models; this test sends no turn.
  stubFindDataModel([]);
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]) });
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  await panel.getByLabelText('OpenData key', { exact: true }).fill(OD_KEY);
  const encryption = vi
    .spyOn(crypto.subtle, 'encrypt')
    .mockRejectedValue(new TypeError('Private key contents'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    encryption.mockRestore();
    log.mockRestore();
  });
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('OpenData could not connect. Try again.');
  expect(log.mock.calls).toEqual([
    ['OpenData connection failed unexpectedly.', { errorClass: 'TypeError' }],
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

it('a second tab cannot send or clear an accepted request and a changed member loses access', async () => {
  await findDataKeys();
  const model = stubFindDataModel(proposalAnswers());
  queryNetwork();
  const studio = await renderFindDataSession();
  const { session } = studio.read();
  const token = createServedToken('member', async () => ({ status: 'changed' }));
  const owner = await openSessionOwner({
    location: { kind: 'server', host: 'studio.example' },
    token,
  });
  if (!owner) throw new Error('Expected a member');
  session.reviewContextChanged(owner);
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(await session.useProposal()).toBe(true);
  await studio.read().editor.commandDeps.chart?.flush();
  const before = structuredClone(model.bodies);
  await holdChartLock(studio.id, true);
  await expect.poll(() => session.view().readOnly).toBe(true);
  session.send(QUESTION, { continuation: { rows: 9, columns: 2 } });
  session.clearContinuation();
  expect(session.view().receipt?.request.brief).toEqual([QUESTION]);
  expect(model.bodies).toEqual(before);
  await expect(token.refreshToken('member')).rejects.toBeInstanceOf(StoreFolderChangedError);
  session.editorChanged();
  expect(session.view().receipt).toBeUndefined();
  expect(session.view().transcript.entries).toEqual([]);
});

it('revoking workspace access blocks sending but keeps the accepted request', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, { ownKeys: false });
  const opened = await openStore();
  if (!opened.token) throw new Error('Expected a workspace token.');
  const { deps } = editorOver(pendingTableProject('Rent'));
  const session = createAssistantSession({
    commands: deps,
    record: null,
    hostname: location.hostname,
    organization: {
      host: location.host,
      transport: createOrganizationTransport(opened.token, (input, init) =>
        globalThis.fetch(input, init),
      ),
    },
    saveRecord(record) {
      deps.dispatch({ type: 'assistantRecordChanged', record });
    },
  });
  onTestFinished(() => session.dispose());
  await findDataKeys({ model: false });
  queryNetwork();
  const tool = modelTools([{ name: 'propose_data', input: proposedData().proposal }]);
  await server.provider.queue(CHAT, { frames: [await tool.text()] });
  await server.provider.queue(CHAT, { frames: textFrames('Ready.', 5, 6) });
  await session.restore();
  session.findData(FIND_REQUEST);
  await expect.poll(() => session.view().findData?.needs).toBe('send');
  session.sendFindData(FIND_REQUEST.question);
  await expect.poll(() => session.view().findData?.running).toBe(false);
  expect(session.view().findData?.review?.status).toBe('current');
  expect(await session.useProposal()).toBe(true);
  const before = session.view().transcript;
  await policy(server, { enabled: false });
  await session.restore();
  session.send(QUESTION, { continuation: { rows: 9, columns: 2 } });
  expect(session.view().transcript).toEqual(before);
  expect(session.view().receipt?.request.brief).toEqual([QUESTION]);
  expect(session.view().receipt?.sent).toBe(false);
});

async function memberReview(status: 'ready' | 'changed' | 'unavailable') {
  await findDataKeys();
  const model = stubFindDataModel([...proposalAnswers(), () => modelText('Ready.')]);
  queryNetwork();
  const studio = await renderFindDataSession();
  const { session, editor } = studio.read();
  const token = createServedToken('initial', async () =>
    status === 'ready' ? { status, token: 'replacement' } : { status },
  );
  const owner = await openSessionOwner({
    location: { kind: 'server', host: 'studio.example' },
    token,
  });
  if (!owner) throw Error('Expected a member');
  session.reviewContextChanged(owner);
  await sendSessionFindData(studio);
  await planReady(studio);
  expect(await session.useProposal()).toBe(true);
  session.setSendRows(true);
  session.setSendImages(true);
  const flush = () => editor.commandDeps.chart?.flush();
  await flush();
  const saved = () => studio.store.getAssistant(studio.id);
  const before = await saved();
  if (!before?.continuation) throw Error('Missing receipt');
  return { session, editor, model, token, before, flush, saved };
}

it('a verified token rotation preserves the member record through the next Send', async () => {
  const { session, token, before, flush, saved } = await memberReview('ready');
  await token.refreshToken('initial');
  session.editorChanged();
  session.send('Are we ready?');
  await expect.poll(() => session.view().running).toBe(false);
  await flush();
  const record = await saved();
  expect(record).toEqual({
    ...before,
    requestMode: { replyId: record?.transcript.entries.at(-1)?.id, kind: 'edit' },
    transcript: {
      entries: [
        ...before.transcript.entries,
        { id: expect.any(String), role: 'divider', text: 'Earlier messages weren’t sent.' },
        { id: expect.any(String), role: 'you', text: 'Are we ready?' },
        { id: expect.any(String), role: 'assistant', text: 'Ready.', status: 'done', changes: [] },
      ],
    },
  });
});

it.each(['signed out', 'unverified', 'using another session'])(
  'a member who is %s cannot send or overwrite the saved record',
  async (reason) => {
    const { session, editor, model, token, before, flush, saved } =
      await memberReview('unavailable');
    const sent = structuredClone(model.bodies);
    if (reason === 'signed out')
      editor.commandDeps.dispatch({ type: 'saveStopped', signedOut: true });
    else if (reason === 'using another session')
      session.reviewContextChanged(
        await openSessionOwner({
          location: { kind: 'server', host: 'studio.example' },
          token: createServedToken('other', async () => ({ status: 'unavailable' })),
        }),
      );
    else await token.refreshToken('initial');
    session.editorChanged();
    session.send('Are we ready?');
    expect(session.view().running).toBe(false);
    session.clearContinuation();
    session.setSendRows(false);
    await expect.poll(() => session.view().running).toBe(false);
    await flush();
    expect(model.bodies).toEqual(sent);
    expect(editor.commandDeps.getState().assistant).toEqual(before);
    expect(await saved()).toEqual(before);
    expect(session.view().receipt?.request).toEqual(before.continuation);
  },
);

it('a confirmed member change clears chat without a receipt and never saves that clear', async () => {
  const { session, token, flush, saved } = await memberReview('changed');
  session.clearContinuation();
  await flush();
  const before = await saved();
  expect(session.view().transcript.entries).toHaveLength(1);
  await expect(token.refreshToken('initial')).rejects.toBeInstanceOf(StoreFolderChangedError);
  session.editorChanged();
  expect(session.view().transcript.entries).toEqual([]);
  session.newConversation();
  await flush();
  expect(await saved()).toEqual(before);
});

it('an injected accounts refresh refuses a different member on the same host', async () => {
  const server = await accountsServer();
  const { token } = await openStore();
  if (!token) throw Error('Expected a served library.');
  await server.signIn(server.accounts.member.email);
  await expect(token.refreshToken(token.currentToken()).then(Boolean)).rejects.toBeInstanceOf(
    StoreFolderChangedError,
  );
});

it('a library whose owner was never known can still be edited with the assistant', async () => {
  await findDataKeys();
  stubFindDataModel([]);
  const studio = await renderFindDataSession();
  const { session } = studio.read();
  session.reviewContextChanged(null);
  expect(session.view().readOnly).toBe(false);
});
