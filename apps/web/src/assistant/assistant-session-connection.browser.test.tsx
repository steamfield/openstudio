/** Exercises checking a provider key, switching provider or model, malformed stored records and viewer tabs. */

import { SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import key401Recording from '@openstudio/assistant/test/recordings/openai/acceptance-key-401.json';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import twoParallelCallsRecording from '@openstudio/assistant/test/recordings/openai/two-parallel-calls.json';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { deleteDB } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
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
import { keyLines } from './keys/vault';
import { KEYS_DATABASE } from './keys/vault-names';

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
});
