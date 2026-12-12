/** Exercises checking, keeping, restoring and forgetting a provider key, switching provider or model, and named-provider endpoints. */

import { SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import key401Recording from '@openstudio/assistant/test/recordings/openai/acceptance-key-401.json';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import twoParallelCallsRecording from '@openstudio/assistant/test/recordings/openai/two-parallel-calls.json';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { deleteDB, openDB } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { createAssistantSession } from './assistant-session';
import {
  CUSTOM_BASE_URL,
  connectedSession,
  type EntryWithoutId,
  expectTranscript,
  liveEditorDeps,
  registerSessionCleanup,
  replayExchange,
  SECOND_MODEL,
  stubProviderFetch,
  TEST_KEY,
  TEST_MODEL,
  userText,
} from './assistant-session.test-support';
import { useKeyPresent } from './key-present';
import { forgetKey, getKey, keepKey, keyLines } from './keys/vault';
import { KEYS_DATABASE } from './keys/vault-names';

function KeyPresence() {
  return <p>{useKeyPresent() ? 'Connected key' : 'No connected key'}</p>;
}

describe('createAssistantSession', () => {
  it('checks the key before keeping it, and sets RFC copy while keeping nothing on 401', async () => {
    await deleteDB(KEYS_DATABASE);
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models')) {
        return replayExchange(key401Recording.exchanges[0], signal);
      }
      throw new Error(`Unexpected request: ${request.method} ${request.url}`);
    });
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const session = createAssistantSession({
      commands: harness.deps,
      record: null,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    registerSessionCleanup(session);

    await session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: true,
    });

    expect(session.view().connection).toEqual({ state: 'none' });
    expect(session.view().connectError).toBe(
      'Custom endpoint refused this key: “Provider refused this request”. Check that you copied all of it.',
    );
    expect(await keyLines()).toEqual([]);
  });

  it('adds a divider on chooseModel and clears native history for the next request', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
    });

    const session = createAssistantSession({
      commands: harness.deps,
      record: null,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    registerSessionCleanup(session);

    await session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });

    session.send('First question');
    await expect.poll(() => session.view().running).toBe(false);

    session.chooseModel(SECOND_MODEL);
    expect(session.view().connection).toMatchObject({ state: 'connected', model: SECOND_MODEL });
    expectTranscript(session, [
      { role: 'you', text: 'First question' },
      {
        role: 'assistant',
        text: 'Updated the title and y-axis title.',
        changes: [],
        status: 'done',
      },
      { role: 'divider', text: `Custom endpoint · ${SECOND_MODEL}` },
    ]);

    const secondUser = userText(harness.state().history.present, 'Second question');
    session.send('Second question');
    await expect.poll(() => session.view().running).toBe(false);

    const chatRequests = requests.filter((request) => request.url.endsWith('/chat/completions'));
    expect(chatRequests).toHaveLength(2);
    const secondBody = chatRequests[1].body as { model: string; messages: unknown[] };
    expect({ model: secondBody.model, messages: secondBody.messages }).toEqual({
      model: SECOND_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: secondUser },
      ],
    });
  });

  it('changing provider waits for a model before adding exactly one transcript divider', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    stubProviderFetch((request, signal) => {
      if (request.url.includes('openrouter.ai'))
        return Response.json({
          data: [{ id: 'review/model', name: 'Review model', supported_parameters: ['tools'] }],
        });
      return replayExchange(
        request.url.endsWith('/models')
          ? modelsRecording.exchanges[0]
          : twoParallelCallsRecording.exchanges[1],
        signal,
      );
    });
    const session = await connectedSession(harness);
    session.send('First question');
    await expect.poll(() => session.view().running).toBe(false);
    const earlier: EntryWithoutId[] = [
      { role: 'you', text: 'First question' },
      {
        role: 'assistant',
        text: 'Updated the title and y-axis title.',
        changes: [],
        status: 'done',
      },
    ];
    expectTranscript(session, earlier);
    await session.connect({ provider: 'openrouter', key: TEST_KEY, remember: false });
    expectTranscript(session, earlier);
    session.chooseModel('review/model');
    expectTranscript(session, [...earlier, { role: 'divider', text: 'OpenRouter · review/model' }]);
  });

  it('treats a malformed stored record as no record and warns once with its error class', async () => {
    await deleteDB(KEYS_DATABASE);
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnings.mockRestore());
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));

    const malformed = JSON.parse('{"sendRows":"Private malformed value"}') as AssistantRecord;
    const session = createAssistantSession({
      commands: harness.deps,
      record: malformed,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    registerSessionCleanup(session);

    expect(session.view().sendRows).toBe(false);
    expect(session.view().transcript).toEqual({ entries: [] });
    expect(warnings.mock.calls).toEqual([
      ['Could not read the chart assistant record.', { errorClass: 'AssistantRecordError' }],
    ]);
  });

  it('a viewer tab is read-only and refuses to send', async () => {
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      throw new Error(`Unexpected request: ${request.url}`);
    });
    const session = await connectedSession(harness);
    expect(session.view().readOnly).toBe(false);

    harness.dispatch({ type: 'chartLockLost' });
    expect(session.view().readOnly).toBe(true);
    const requestsBeforeViewer = requests.length;
    session.send('Should be ignored');
    expect(session.view().running).toBe(false);
    expect(requests.length).toBe(requestsBeforeViewer);
  });

  it('reports restoring from restore start until its promise resolves without a kept key', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const session = createAssistantSession({
      commands: harness.deps,
      record: null,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    registerSessionCleanup(session);
    const initial = session.view();
    expect(initial.restoring).toBe(false);
    const restoring = session.restore();
    expect(session.view()).toEqual({ ...initial, restoring: true });
    await restoring;
    expect(session.view()).toEqual(initial);
  });

  it('restores a remembered key without repeating checkKey and forgets it cleanly', async () => {
    await deleteDB(KEYS_DATABASE);
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      throw new Error(`Unexpected request: ${request.url}`);
    });
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const first = createAssistantSession({
      commands: harness.deps,
      record: null,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    registerSessionCleanup(first);

    await first.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: true,
    });
    // connect runs checkKey (/models) + listModels (/models).
    expect(requests.filter((request) => request.url.endsWith('/models'))).toHaveLength(2);
    first.dispose();

    const second = createAssistantSession({
      commands: harness.deps,
      record: null,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    await second.restore();
    // restore runs listModels only (checkKey not repeated).
    expect(requests.filter((request) => request.url.endsWith('/models'))).toHaveLength(3);
    expect(second.view().connection).toMatchObject({
      state: 'connected',
      model: TEST_MODEL,
      key: { provider: 'custom', remembered: true, baseUrl: CUSTOM_BASE_URL },
    });

    await second.forget();
    expect(second.view().connection).toEqual({ state: 'none' });
    expect(await keyLines()).toEqual([]);
  });

  it('starts a new conversation with a divider when connecting a different provider', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
    });

    const session = createAssistantSession({
      commands: harness.deps,
      record: null,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
    registerSessionCleanup(session);

    await session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    session.send('First provider question');
    await expect.poll(() => session.view().running).toBe(false);

    await session.connect({
      provider: 'openai',
      key: TEST_KEY,
      model: TEST_MODEL,
      remember: false,
    });
    expectTranscript(session, [
      { role: 'you', text: 'First provider question' },
      {
        role: 'assistant',
        text: 'Updated the title and y-axis title.',
        changes: [],
        status: 'done',
      },
      { role: 'divider', text: `OpenAI · ${TEST_MODEL}` },
    ]);

    const secondUser = userText(harness.state().history.present, 'Second provider question');
    session.send('Second provider question');
    await expect.poll(() => session.view().running).toBe(false);
    const chatRequests = requests.filter((request) => request.url.endsWith('/chat/completions'));
    expect(chatRequests).toHaveLength(2);
    const secondBody = chatRequests[1].body as { model: string; messages: unknown[] };
    expect({ model: secondBody.model, messages: secondBody.messages }).toEqual({
      model: TEST_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: secondUser },
      ],
    });
  });
});

it.each([
  'reply',
  'suggestion',
  'reply with unavailable storage',
] as const)('removes a rejected OpenRouter key after a %s and cannot restore it', async (mode) => {
  await deleteDB(KEYS_DATABASE);
  for (const provider of ['custom', 'openai', 'anthropic', 'gemini', 'openrouter'] as const)
    await forgetKey(provider);
  stubProviderFetch((request) =>
    request.method === 'GET'
      ? Response.json({ data: [{ id: 'test-model', supported_parameters: ['tools'] }] })
      : Response.json({ error: { message: 'Key revoked' } }, { status: 401 }),
  );
  const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
  const makeSession = () =>
    createAssistantSession({
      commands: harness.deps,
      record: null,
      saveRecord: harness.saveRecord,
      hostname: 'localhost',
    });
  const session = makeSession();
  registerSessionCleanup(session);
  const screen = await render(<KeyPresence />);
  onTestFinished(cleanup);
  await session.connect({
    provider: 'openrouter',
    key: TEST_KEY,
    model: 'test-model',
    remember: mode === 'reply',
  });
  expect(session.view().connection.state).toBe('connected');
  await expect.element(screen.getByText('Connected key', { exact: true })).toBeVisible();
  const denied =
    mode === 'reply with unavailable storage'
      ? vi.spyOn(indexedDB, 'open').mockImplementation(() => {
          throw new DOMException('Storage denied', 'SecurityError');
        })
      : undefined;
  try {
    if (mode === 'suggestion') session.suggestCharts('Suggest a chart');
    else session.send('Describe the chart');
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().connection).toEqual({ state: 'none' });
    await expect.element(screen.getByText('No connected key', { exact: true })).toBeVisible();
  } finally {
    denied?.mockRestore();
  }
  expect(await getKey('openrouter')).toBeNull();
  expect(await keyLines()).toEqual([]);
  session.dispose();
  const restored = makeSession();
  registerSessionCleanup(restored);
  await restored.restore();
  expect(restored.view().connection).toEqual({ state: 'none' });
});

it('keeps named-provider credentials at its own endpoint despite a caller base URL', async () => {
  await deleteDB(KEYS_DATABASE);
  const { requests } = stubProviderFetch(() => Response.json({ data: [{ id: TEST_MODEL }] }));
  const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
  const session = createAssistantSession({
    commands: harness.deps,
    record: null,
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  await session.connect({
    provider: 'openai',
    key: TEST_KEY,
    baseUrl: 'https://untrusted.example/v1',
    remember: false,
  });
  expect(session.view().connection.state).toBe('connected');
  expect(requests.map(({ url }) => url)).toEqual([
    'https://api.openai.com/v1/models',
    'https://api.openai.com/v1/models',
  ]);
  expect(await getKey('openai')).toEqual({
    provider: 'openai',
    label: '••••0000',
    remembered: false,
    key: TEST_KEY,
  });
});

it('restores named-provider credentials at its own endpoint despite stale stored endpoint metadata', async () => {
  await deleteDB(KEYS_DATABASE);
  for (const provider of ['custom', 'openai', 'anthropic', 'gemini', 'openrouter'] as const)
    await forgetKey(provider);
  await keepKey('openai', TEST_KEY, { remember: true, baseUrl: 'https://untrusted.example/v1' });
  const { requests } = stubProviderFetch(() => Response.json({ data: [{ id: TEST_MODEL }] }));
  const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
  const session = createAssistantSession({
    commands: harness.deps,
    record: null,
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  await session.restore();
  expect(session.view().connection).toEqual({
    state: 'connected',
    key: { provider: 'openai', label: '••••0000', remembered: true },
    models: [{ id: 'gpt-6.1-sol', label: 'gpt-6.1-sol', tested: true }],
    model: '',
  });
  expect(requests.map(({ url }) => url)).toEqual(['https://api.openai.com/v1/models']);
});

it.each([
  'dispose',
  'replaceRecord',
] as const)('keeps an auth ending intact when %s interrupts vault cleanup', async (lifecycle) => {
  stubProviderFetch((request, signal) =>
    replayExchange(
      request.url.endsWith('/models') ? modelsRecording.exchanges[0] : key401Recording.exchanges[0],
      signal,
    ),
  );
  const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
  const session = await connectedSession(harness);
  const database = await openDB(KEYS_DATABASE, 1);
  const transaction = database.transaction('keys', 'readwrite');
  let held = true;
  const blocking = (async () => {
    while (held) await transaction.store.get('custom');
    await transaction.done;
  })();
  try {
    session.send('Expired key');
    await expect.poll(() => session.view().connection.state).toBe('none');
    expect(session.view().running).toBe(true);
    const entries = session.view().transcript.entries;
    const ended = {
      sendRows: false,
      transcript: {
        entries: [
          { role: 'you', id: entries[0].id, text: 'Expired key' },
          {
            role: 'assistant',
            id: entries[1].id,
            text: '',
            changes: [],
            status: 'providerError',
            error: 'Custom endpoint no longer accepts this key. Sign in again or paste a new key.',
            detail: 'Provider refused this request',
          },
        ],
      },
    };
    const replacement: AssistantRecord = {
      sendRows: true,
      transcript: {
        entries: [
          { role: 'you', id: entries[0].id, text: 'Stored replacement request' },
          {
            role: 'assistant',
            id: entries[1].id,
            text: 'Stored replacement answer',
            changes: [],
            status: 'done',
          },
        ],
      },
    };
    const savedBefore = structuredClone(harness.savedRecords);
    if (lifecycle === 'dispose') {
      session.dispose();
      expect(harness.savedRecords).toEqual([...savedBefore, ended]);
    } else session.replaceRecord(replacement);
    held = false;
    await blocking;
    await expect
      .poll(() => harness.actions.filter(({ type }) => type === 'editGroupClosed'))
      .toEqual([{ type: 'editGroupClosed', group: `assistant:${entries[1].id}` }]);
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().transcript).toEqual(
      lifecycle === 'dispose' ? ended.transcript : replacement.transcript,
    );
    expect(harness.savedRecords).toEqual(
      lifecycle === 'dispose' ? [...savedBefore, ended] : savedBefore,
    );
  } finally {
    held = false;
    await blocking;
    database.close();
  }
});
