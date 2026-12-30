/** Follows one-reply sharing through the real editor, provider adapter and outgoing requests. */
import { sseResponse } from '@openstudio/assistant/test/sse';
import { parseAssistantRecord } from '@openstudio/library/assistant-record';
import { expect, it, vi } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import { accountsServer } from '../test/local-server';
import { type ModelAnswer, modelText, modelTools, stubCustomModel } from '../test/network/models';
import { enableAssistant } from '../test/organization-assistant';
import { buildTurnMessage } from './assistant-preview';
import { type AssistantSession, createAssistantSession } from './assistant-session';
import {
  connectedSession,
  createHeldStreamResponse,
  liveEditorDeps,
  registerSessionCleanup,
  SECOND_MODEL,
  sentBody,
  stubProviderFetch,
  TEST_KEY,
  TEST_MODEL,
} from './assistant-session.test-support';
import { createOrganizationTransport } from './organization';
import { CHAT, policy } from './organization.test-support';

const prompt = 'Which companies are listed?';
const compute = { name: 'compute_rows', input: { transforms: [], columns: ['company'] } };
const blocked = () => modelTools([compute, compute]);
const answer = () => modelText('Amazon and Apple.');
const user = (content: string) => ({ role: 'user', content });
const finalAnswer = { role: 'assistant', content: 'Amazon and Apple.' };
const rowsResult = {
  role: 'tool',
  tool_call_id: 'call-0',
  content: JSON.stringify({
    columns: ['company'],
    rows: [
      { company: 'Amazon' },
      { company: 'Apple' },
      { company: 'Amazon' },
      { company: 'Apple' },
    ],
    totalRows: 4,
    truncated: false,
  }),
};

async function settled(session: AssistantSession) {
  await expect.poll(() => session.view().running).toBe(false);
  return session.view().transcript.entries.findLast((entry) => entry.role === 'assistant');
}

async function refusal(...responses: ModelAnswer[]) {
  const harness = liveEditorDeps(assistantChart());
  const { bodies } = stubCustomModel([blocked, ...responses]);
  const session = await connectedSession(harness);
  const initial = sentBody(session.preview(prompt));
  session.send(prompt);
  const reply = await settled(session);
  expect(reply).toEqual({
    id: expect.any(String),
    role: 'assistant',
    text: '',
    changes: [],
    status: 'failed',
    needs: 'rows',
    error: 'This needs individual chart rows. They are off.',
    detail:
      'Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.',
  });
  if (!reply) throw new Error('Missing refusal');
  return { session, harness, bodies, id: reply.id, initial };
}

it('shares once across tool rounds and sends only author text and the final answer next', async () => {
  const { session, harness, bodies, id, initial } = await refusal(
    () => modelTools([compute]),
    answer,
    answer,
  );
  session.retry(id, { shareRows: true });
  session.retry(id, { shareRows: true });
  await settled(session);
  session.retry(id, { shareRows: true });
  expect(session.view().running).toBe(false);
  session.send(prompt);
  await settled(session);
  const [system, ordinary] = initial.messages;
  expect(bodies[1]).toEqual({
    ...initial,
    messages: [
      ...initial.messages,
      {
        role: 'assistant',
        content:
          '[This reply ended before it finished: compute_rows kept failing; its last error was: Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.. No changes were applied.]',
      },
      user(buildTurnMessage(harness.state().history.present, true, prompt).text),
    ],
  });
  expect(bodies[2].messages.at(-1)).toEqual(rowsResult);
  expect(bodies.slice(3)).toEqual([
    { ...initial, messages: [system, user(prompt), user(prompt), finalAnswer, ordinary] },
  ]);
  expect(harness.savedRecords.map((r) => [r.sendRows, r.rowChoice])).toEqual(
    Array(6).fill([false, undefined]),
  );
});

it('Keep rows off dismisses for good without sending, editing or changing the preference', async () => {
  const { session, harness, bodies, id, initial } = await refusal();
  // The author may have switched the chart preference since the offer appeared.
  session.setSendRows(true);
  const before = structuredClone(harness.state().history);
  session.keepRowsOff(id);
  expect(session.view().sendRows).toBe(true);
  session.retry(id, { shareRows: true });
  expect(harness.state().history).toEqual(before);
  // The dismissal is saved, so reopening the chart does not offer the share again.
  const saved = harness.savedRecords.at(-1);
  expect([saved?.sendRows, saved?.rowChoice]).toEqual([false, 'on']);
  expect(saved?.transcript.entries.at(-1)).not.toHaveProperty('needs');
  expect(bodies).toEqual([initial]);
  expect(session.view().running).toBe(false);
  expect(session.view().transcript.entries.at(-1)).not.toHaveProperty('needs');
});

it('rebuilds a retry after a manual edit using the current chart', async () => {
  const { session, harness, bodies, id } = await refusal(answer);
  expect(
    harness.commands.apply({ name: 'text.set', input: { key: 'title', text: 'Manual title' } }),
  ).toBe(true);
  session.editorChanged();
  session.retry(id, { shareRows: true });
  await settled(session);
  expect(bodies[1].messages.at(-1)).toEqual(
    user(buildTurnMessage(harness.state().history.present, true, prompt).text),
  );
  expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
    'Set the title to “Manual title”',
  ]);
});

it('ignores Share after losing the chart lock', async () => {
  const { session, harness, bodies, id, initial } = await refusal();
  harness.dispatch({ type: 'chartLockLost' });
  session.editorChanged();
  session.retry(id, { shareRows: true });
  expect(session.view().running).toBe(false);
  expect(bodies).toEqual([initial]);
});

const finish = (reason: string) => () =>
  sseResponse([
    `data: {"choices":[{"index":0,"delta":{"content":"Partial answer"},"finish_reason":"${reason}"}]}\n\ndata: [DONE]\n\n`,
  ]);
const crash = () =>
  new Response(
    new ReadableStream({
      start(c) {
        c.error(new Error('Stream crashed unexpectedly'));
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
it.each([
  ['limit', finish('length')],
  ['refused', finish('content_filter')],
  ['providerError', () => Response.json({ error: { message: 'Bad request' } }, { status: 400 })],
  [
    'failed',
    () =>
      modelTools([
        { name: 'unknown', input: {} },
        { name: 'unknown', input: {} },
      ]),
  ],
  ['unexpected', crash],
] as const)('discards shared tool results on %s before the next request', async (status, end) => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const edit = { name: 'text_set', input: { key: 'title', text: 'Revenue' } };
    const { session, harness, bodies, id, initial } = await refusal(
      () => modelTools(status === 'limit' ? [edit, compute] : [compute]),
      end,
      answer,
    );
    session.retry(id, { shareRows: true });
    const last = await settled(session);
    expect(last).toMatchObject({ status: status === 'unexpected' ? 'failed' : status });
    if (status === 'unexpected')
      expect(errors.mock.calls).toEqual([
        [
          'Assistant reply failed unexpectedly.',
          { provider: 'custom', model: TEST_MODEL, errorClass: 'Error' },
        ],
      ]);
    expect(bodies[2].messages.at(-1)).toEqual({
      ...rowsResult,
      tool_call_id: status === 'limit' ? 'call-1' : 'call-0',
    });
    const next = status === 'limit' ? 'Continue' : prompt;
    if (status === 'providerError' && last) session.retry(last.id);
    else session.send(next);
    await settled(session);
    expect(bodies.slice(3)).toEqual([
      {
        ...initial,
        messages: [
          initial.messages[0],
          user(prompt),
          user(prompt),
          ...(status === 'limit'
            ? [
                {
                  role: 'assistant',
                  content:
                    '[This reply ended before it finished: it reached the maxTokens limit. These changes were applied and kept: Set the title to “Revenue”.]',
                },
              ]
            : []),
          user(buildTurnMessage(harness.state().history.present, false, next).text),
        ],
      },
    ]);
  } finally {
    errors.mockRestore();
  }
});

it.each(['stop', 'dispose', 'model', 'source'] as const)(
  'interrupts a one-time tool round on %s',
  async (action) => {
    const { session, harness, bodies, id, initial } = await refusal(
      () => modelTools([compute]),
      (_, signal) => createHeldStreamResponse(signal).response,
      answer,
    );
    session.retry(id, { shareRows: true });
    await expect.poll(() => bodies[2]?.messages.at(-1)).toEqual(rowsResult);
    if (action === 'dispose') session.dispose();
    if (action === 'stop') session.stop();
    if (action === 'model') session.chooseModel(SECOND_MODEL);
    if (action === 'source') {
      expect(
        harness.commands.apply({
          name: 'data.setCells',
          input: { start: { row: 0, column: 'revenue' }, cells: [['101']] },
        }),
      ).toBe(true);
      expect(harness.state().history.past.map((step) => step.label)).toEqual([
        'Edit revenue, row 1',
      ]);
      session.editorChanged();
    }
    expect(await settled(session)).toMatchObject({ status: 'stopped' });
    session.send(prompt);
    await settled(session);
    const current = buildTurnMessage(harness.state().history.present, false, prompt).text;
    const history = action === 'stop' ? [user(prompt), user(prompt)] : [];
    expect(bodies.slice(3)).toEqual(
      action === 'dispose'
        ? []
        : [
            {
              ...initial,
              ...(action === 'model' ? { model: SECOND_MODEL } : {}),
              messages: [initial.messages[0], ...history, user(current)],
            },
          ],
    );
  },
);

it('revoking saved sharing drops past rows and aborts an in-flight tool reply', async () => {
  const harness = liveEditorDeps(assistantChart());
  const { bodies } = stubCustomModel([
    () => modelTools([compute]),
    answer,
    (_, signal) => createHeldStreamResponse(signal).response,
    answer,
  ]);
  const session = await connectedSession(harness);
  const initial = sentBody(session.preview(prompt));
  session.setSendRows(true);
  session.send(prompt);
  await settled(session);
  expect(bodies[1].messages.at(-1)).toEqual(rowsResult);
  session.send('Wait');
  await expect.poll(() => bodies.length).toBe(3);
  session.setSendRows(false);
  expect(await settled(session)).toMatchObject({ status: 'stopped' });
  session.send(prompt);
  await settled(session);
  expect(bodies.slice(3)).toEqual([
    {
      ...initial,
      messages: [initial.messages[0], user(prompt), finalAnswer, user('Wait'), initial.messages[1]],
    },
  ]);
});

it('never infers a grant from legacy text or malformed needs', async () => {
  const { session, bodies, initial } = await refusal();
  const reply = {
    id: 'legacy',
    role: 'assistant',
    status: 'failed',
    changes: [],
    text: '',
    error: 'This needs individual chart rows. They are off.',
    retryable: true,
  };
  const record = {
    sendRows: false,
    transcript: { entries: [{ id: 'author', role: 'you', text: prompt }, reply] },
  };
  expect(parseAssistantRecord(record)).toEqual(record);
  session.replaceRecord(parseAssistantRecord(record));
  session.retry(reply.id, { shareRows: true });
  expect(session.view().running).toBe(false);
  expect(bodies).toEqual([initial]);
  const malformed = parseAssistantRecord({
    ...record,
    transcript: { entries: [record.transcript.entries[0], { ...reply, needs: true }] },
  });
  expect(malformed).toEqual(record);
  session.replaceRecord(malformed);
  session.retry(reply.id, { shareRows: true });
  expect(session.view().running).toBe(false);
  expect(bodies).toEqual([initial]);
});

it('rechecks workspace permission before Share and during a shared reply', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server);
  const harness = liveEditorDeps(assistantChart());
  const session = createAssistantSession({
    organization: {
      host: location.host,
      transport: createOrganizationTransport(
        { currentToken: () => server.token, refreshToken: async () => null },
        (input, init) => globalThis.fetch(input, init),
      ),
    },
    commands: harness.deps,
    record: null,
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  await session.restore();
  const frames = (await blocked().text())
    .split('\n\n')
    .filter(Boolean)
    .map((frame) => `${frame}\n\n`);
  await server.provider.queue(CHAT, { frames });
  session.send(prompt);
  const reply = await settled(session);
  if (reply?.needs !== 'rows') throw new Error('Expected a row refusal.');
  async function permit(sendRows: boolean) {
    expect((await policy(server, { sendRows })).status).toBe(200);
    await session.restore();
  }
  await permit(false);
  session.retry(reply.id, { shareRows: true });
  expect(session.view().running).toBe(false);
  await permit(true);
  await server.provider.queue(CHAT, {
    frames: [
      'data: {"choices":[{"index":0,"delta":{"content":"Reading."},"finish_reason":null}]}\n\n',
    ],
    hold: true,
  });
  session.retry(reply.id, { shareRows: true });
  await expect.poll(() => session.view().transcript.entries.at(-1)?.text).toBe('Reading.');
  await permit(false);
  expect(await settled(session)).toMatchObject({ status: 'stopped' });
  expect((await server.provider.requests()).filter(({ path }) => path === CHAT)).toHaveLength(2);
});

it('Undo and try again reverts the edit without granting rows', async () => {
  const harness = liveEditorDeps(assistantChart());
  const { bodies } = stubCustomModel([
    () =>
      modelTools([
        { name: 'text_set', input: { key: 'title', text: 'Revenue' } },
        compute,
        compute,
      ]),
    answer,
  ]);
  const session = await connectedSession(harness);
  const initial = sentBody(session.preview(prompt));
  session.send(prompt);
  const reply = await settled(session);
  if (reply?.needs !== 'rows') throw new Error('Expected a row refusal.');
  expect(harness.state().history.past.map((step) => step.label)).toEqual([
    'Assistant: Set the title to “Revenue”',
  ]);
  session.retry(reply.id, { undo: true });
  await settled(session);
  expect(harness.state().history.past).toEqual([]);
  expect(bodies.slice(1)).toEqual([
    {
      ...initial,
      messages: [
        ...initial.messages,
        {
          role: 'assistant',
          content:
            '[This reply ended before it finished: compute_rows kept failing; its last error was: Rows are not sent for this chart, so compute_rows can only return aggregate results. Add an aggregate step.. These changes were applied, then the author undid them: Set the title to “Revenue”.]',
        },
        initial.messages[1],
      ],
    },
  ]);
});

it('drops a pending one-time reply when the provider changes', async () => {
  const harness = liveEditorDeps(assistantChart());
  const turns: ModelAnswer[] = [
    blocked,
    () => modelTools([compute]),
    (_, signal) => createHeldStreamResponse(signal).response,
    answer,
  ];
  const { requests } = stubProviderFetch((request, signal) => {
    if (request.method === 'GET') return Response.json({ data: [{ id: TEST_MODEL }] });
    const turn = turns.shift();
    if (!turn) throw new Error('Unexpected provider turn.');
    return turn(request.body as Parameters<ModelAnswer>[0], signal);
  });
  const session = await connectedSession(harness);
  const chats = () => requests.filter((r) => r.url.endsWith('/chat/completions'));
  session.send(prompt);
  const reply = await settled(session);
  if (reply?.needs !== 'rows') throw new Error('Expected a row refusal.');
  session.retry(reply.id, { shareRows: true });
  await expect.poll(() => chats().length).toBe(3);
  await session.connect({ provider: 'openai', key: TEST_KEY, model: TEST_MODEL, remember: false });
  expect(await settled(session)).toMatchObject({ status: 'stopped' });
  const expected = sentBody(session.preview(prompt));
  session.send(prompt);
  await settled(session);
  expect(
    chats()
      .slice(3)
      .map(({ url, body }) => ({ url, body })),
  ).toEqual([
    {
      url: 'https://api.openai.com/v1/chat/completions',
      body: { ...expected, messages: (chats()[0].body as typeof expected).messages },
    },
  ]);
});

it('keeps a shared reply and its rows through an edit the assistant makes to the data', async () => {
  const rename = {
    name: 'data_renameColumn',
    input: { column: 'revenue', name: 'Revenue' },
  };
  const { session, harness, bodies, id } = await refusal(
    () => modelTools([rename]),
    () => modelTools([compute]),
    answer,
  );
  session.retry(id, { shareRows: true });
  expect(await settled(session)).toMatchObject({ status: 'done', text: 'Amazon and Apple.' });
  expect(bodies[3].messages.at(-1)).toEqual(rowsResult);
  expect(harness.state().history.past.map((step) => step.label)).toEqual([
    'Assistant: Rename revenue to Revenue',
  ]);
});

it('keeps the conversation when the author edits a cell and rows were never shared', async () => {
  const harness = liveEditorDeps(assistantChart());
  const { bodies } = stubCustomModel([answer, answer]);
  const session = await connectedSession(harness);
  session.send(prompt);
  await settled(session);
  expect(
    harness.commands.apply({
      name: 'data.setCells',
      input: { start: { row: 0, column: 'revenue' }, cells: [['101']] },
    }),
  ).toBe(true);
  session.editorChanged();
  session.send(prompt);
  await settled(session);
  expect(bodies[1].messages).toEqual([
    ...bodies[0].messages,
    finalAnswer,
    user(buildTurnMessage(harness.state().history.present, false, prompt).text),
  ]);
});
