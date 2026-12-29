/** Exercises how an assistant session recovers from expired keys, dropped streams, failed replacement connections and viewer-tab limits. */

import { SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { ProviderError } from '@openstudio/assistant/model-client';
import anthropicModels from '@openstudio/assistant/test/recordings/anthropic/acceptance-models.json';
import anthropicText from '@openstudio/assistant/test/recordings/anthropic/text.json';
import geminiModels from '@openstudio/assistant/test/recordings/gemini/acceptance-models.json';
import geminiText from '@openstudio/assistant/test/recordings/gemini/text.json';
import key401Recording from '@openstudio/assistant/test/recordings/openai/acceptance-key-401.json';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import suggestTitleRecording from '@openstudio/assistant/test/recordings/openai/session-suggest-title.json';
import twiceFailedRecording from '@openstudio/assistant/test/recordings/openai/session-twice-failed.json';
import twoParallelCallsRecording from '@openstudio/assistant/test/recordings/openai/two-parallel-calls.json';
import { deleteDB } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import { modelText, stubCustomModel } from '../test/network/models';
import { connectCopy, endingCopy, UNEXPECTED_STOP_COPY } from './assistant-copy';
import { createAssistantSession } from './assistant-session';
import {
  ANNOTATION_TEXT_REFUSAL,
  CUSTOM_BASE_URL,
  connectedSession,
  createHeldStreamResponse,
  expectTranscript,
  liveEditorDeps,
  registerSessionCleanup,
  replayExchange,
  SECOND_MODEL,
  STOPPED_COPY,
  sentBody,
  stubProviderFetch,
  TEST_KEY,
  TEST_MODEL,
} from './assistant-session.test-support';
import { KEYS_DATABASE } from './keys/vault-names';

describe('connection failures, interrupted replies and viewer restrictions', () => {
  it('stores fixed bad-request copy and quotes connection details only in setup', () => {
    expect(
      endingCopy(
        { kind: 'providerError', error: new ProviderError('badRequest', 'custom', TEST_KEY) },
        'custom',
      ),
    ).toBe('Custom endpoint declined the request. Try again, or choose another model.');
    expect(connectCopy(new ProviderError('badRequest', 'custom', 'Unknown model'), 'custom')).toBe(
      'Custom endpoint refused this connection: “Unknown model”. Check the base URL and model name.',
    );
    expect(connectCopy(new ProviderError('badRequest', 'custom', ''), 'custom')).toBe(
      'Custom endpoint declined this connection request.',
    );
    expect(endingCopy({ kind: 'limit', which: 'toolCalls' }, 'custom')).toBe(
      'Stopped at the 600-tool-call limit. Changes so far are one undo step.',
    );
    expect(endingCopy({ kind: 'limit', which: 'turns' }, 'custom')).toBe(
      'Stopped at the 200-round limit. Changes so far are one undo step.',
    );
    expect(endingCopy({ kind: 'limit', which: 'maxTokens' }, 'custom')).toBe(
      'Stopped at the answer length limit. Changes so far are one undo step.',
    );
  });

  for (const provider of ['anthropic', 'gemini'] as const) {
    it(`matches the ${provider} preview to its actual SDK wire body`, async () => {
      await deleteDB(KEYS_DATABASE);
      const harness = liveEditorDeps(assistantChart());
      const recordings =
        provider === 'anthropic'
          ? { models: anthropicModels, text: anthropicText }
          : { models: geminiModels, text: geminiText };
      const { requests } = stubProviderFetch((request, signal) =>
        replayExchange(
          new URL(request.url).pathname.endsWith('/models')
            ? recordings.models.exchanges[0]
            : recordings.text.exchanges[0],
          signal,
        ),
      );
      const session = createAssistantSession({
        commands: harness.deps,
        record: null,
        saveRecord: harness.saveRecord,
        hostname: 'localhost',
      });
      registerSessionCleanup(session);
      await session.connect({
        provider,
        key: TEST_KEY,
        model: recordings.text.model,
        remember: false,
      });
      expect(session.view().connection.state).toBe('connected');
      const preview = session.preview('Describe the chart');
      session.send('Describe the chart');
      await expect.poll(() => session.view().running).toBe(false);
      expect(sentBody(preview)).toEqual(requests.at(-1)?.body);
      expect(preview.body).not.toContain(TEST_KEY);
    });
  }

  it('returns to setup after authentication expires during a reply', async () => {
    stubProviderFetch((request, signal) =>
      replayExchange(
        request.url.endsWith('/models')
          ? modelsRecording.exchanges[0]
          : key401Recording.exchanges[0],
        signal,
      ),
    );
    const session = await connectedSession(liveEditorDeps(assistantChart()));
    session.send('Expired key');
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().connection).toEqual({ state: 'none' });
    expectTranscript(session, [
      { role: 'you', text: 'Expired key' },
      {
        role: 'assistant',
        text: '',
        changes: [],
        status: 'providerError',
        error: 'Custom endpoint no longer accepts this key. Sign in again or paste a new key.',
        detail: 'Provider refused this request',
      },
    ]);
  });

  it('shows not-answering copy for a mid-body transport drop', async () => {
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return new Response(
        new ReadableStream({
          pull(controller) {
            controller.error(new TypeError('Stream lost'));
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      );
    });
    const session = await connectedSession(liveEditorDeps(assistantChart()));
    session.send('Dropped reply');
    await expect.poll(() => session.view().running).toBe(false);
    expectTranscript(session, [
      { role: 'you', text: 'Dropped reply' },
      {
        role: 'assistant',
        text: '',
        changes: [],
        status: 'providerError',
        error:
          'Custom endpoint is not answering right now. Try again in a minute, or choose another model.',
        detail: 'The provider response stream dropped.',
        retryable: true,
      },
    ]);
  });

  for (const reset of ['chooseModel', 'connect'] as const) {
    it(`keeps native history cleared when ${reset} interrupts a held reply`, async () => {
      let holdNext = false;
      let held: ReturnType<typeof createHeldStreamResponse> | undefined;
      const { requests } = stubProviderFetch((request, signal) => {
        if (request.url.endsWith('/models'))
          return replayExchange(modelsRecording.exchanges[0], signal);
        if (holdNext) {
          held = createHeldStreamResponse(signal);
          return held.response;
        }
        return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
      });
      const session = await connectedSession(liveEditorDeps(assistantChart()));
      session.send('Earlier conversation');
      await expect.poll(() => session.view().running).toBe(false);
      holdNext = true;
      session.send('Held request');
      await expect.poll(() => held !== undefined).toBe(true);
      if (reset === 'chooseModel') session.chooseModel(SECOND_MODEL);
      else
        await session.connect({
          provider: 'custom',
          key: TEST_KEY,
          baseUrl: CUSTOM_BASE_URL,
          model: SECOND_MODEL,
          remember: false,
        });
      await expect.poll(() => session.view().running).toBe(false);
      holdNext = false;
      const expected = sentBody(session.preview('Fresh request'));
      session.send('Fresh request');
      await expect.poll(() => session.view().running).toBe(false);
      expect(requests.at(-1)?.body).toEqual(expected);
      expect(expected.messages).toEqual([
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: (expected.messages.at(-1) as { content: string }).content,
        },
      ]);
    });
  }

  it('ignores another send while a reply runs and persists a stopped reply once on disposal', async () => {
    let held: ReturnType<typeof createHeldStreamResponse> | undefined;
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      held = createHeldStreamResponse(signal);
      return held.response;
    });
    const harness = liveEditorDeps(assistantChart());
    const session = await connectedSession(harness);
    session.send('Held request');
    await expect.poll(() => held !== undefined).toBe(true);
    session.send('Ignored request');
    expect(
      requests
        .filter((request) => request.url.endsWith('/chat/completions'))
        .map(({ body }) => body),
    ).toEqual([sentBody(session.preview('Held request'))]);
    expectTranscript(session, [
      { role: 'you', text: 'Held request' },
      { role: 'assistant', text: '', changes: [], status: 'running' },
    ]);
    const savesBeforeDispose = harness.savedRecords.length;
    session.dispose();
    expectTranscript(session, [
      { role: 'you', text: 'Held request' },
      { role: 'assistant', text: '', changes: [], status: 'stopped', error: STOPPED_COPY },
    ]);
    expect(harness.savedRecords).toHaveLength(savesBeforeDispose + 1);
    expect(harness.savedRecords.at(-1)).toEqual({
      sendRows: false,
      transcript: session.view().transcript,
    });
    const saved = structuredClone(harness.savedRecords);
    await expect
      .poll(() => harness.actions.filter(({ type }) => type === 'editGroupClosed'))
      .toEqual([
        { type: 'editGroupClosed', group: `assistant:${session.view().transcript.entries[1].id}` },
      ]);
    session.send('Disposed request');
    session.setSendRows(true);
    expect(harness.savedRecords).toEqual(saved);
  });

  it('keeps a working connection when a replacement connection fails and logs unexpected classes only', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => errors.mockRestore());
    stubProviderFetch((request, signal) => {
      if (request.url.includes('broken'))
        return new Response(
          new ReadableStream({
            pull(controller) {
              controller.error(new Error(TEST_KEY));
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      return replayExchange(
        request.url.endsWith('/models')
          ? modelsRecording.exchanges[0]
          : twoParallelCallsRecording.exchanges[1],
        signal,
      );
    });
    const session = await connectedSession(liveEditorDeps(assistantChart()));
    const previous = session.view().connection;
    await session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: 'http://broken.local/v1',
      model: TEST_MODEL,
      remember: false,
    });
    expect(session.view().connection).toEqual(previous);
    expect(session.view().connectError).toBe('Could not connect to Custom endpoint. Try again.');
    expect(errors.mock.calls).toEqual([
      ['Assistant connect failed unexpectedly.', { provider: 'custom', errorClass: 'TypeError' }],
    ]);
    session.send('Still connected');
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().transcript.entries.at(-1)).toEqual({
      role: 'assistant',
      id: session.view().transcript.entries.at(-1)?.id,
      text: 'Updated the title and y-axis title.',
      status: 'done',
      changes: [],
    });
  });

  it('reports a key deletion failure without rejecting forget', async () => {
    stubProviderFetch((_request, signal) => replayExchange(modelsRecording.exchanges[0], signal));
    const session = await connectedSession(liveEditorDeps(assistantChart()));
    await session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: true,
    });
    const deletion = vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(() => {
      throw new DOMException('Deletion denied', 'InvalidStateError');
    });
    onTestFinished(() => deletion.mockRestore());
    await expect(session.forget()).resolves.toBeUndefined();
    expect(session.view().connection).toEqual({ state: 'none' });
    expect(session.view().transcript).toEqual({ entries: [] });
    expect(session.view().connectError).toBe(
      'This browser can’t remember keys here. Keep the key for this tab only.',
    );
    deletion.mockRestore();
    await session.forget();
    expect(session.view().connection).toEqual({ state: 'none' });
  });

  for (const failure of ['failed', 'unexpected'] as const) {
    it(`keeps changes with ${failure} copy and no whole-reply undo after the group closed`, async () => {
      const harness = liveEditorDeps(assistantChart());
      let turn = 0;
      stubProviderFetch((request, signal) => {
        if (request.url.endsWith('/models'))
          return replayExchange(modelsRecording.exchanges[0], signal);
        turn += 1;
        if (turn === 1) return replayExchange(twiceFailedRecording.exchanges[0], signal);
        if (turn === 2 || failure === 'unexpected') harness.dispatch({ type: 'editGroupClosed' });
        if (failure === 'unexpected')
          return new Response(
            new ReadableStream({
              pull(controller) {
                controller.error(new Error('Unexpected'));
              },
            }),
            { headers: { 'content-type': 'text/event-stream' } },
          );
        return replayExchange(twiceFailedRecording.exchanges[1], signal);
      });
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      onTestFinished(() => errors.mockRestore());
      const session = await connectedSession(harness);
      session.send('Change the title');
      await expect.poll(() => session.view().running).toBe(false);
      expect(harness.state().history.present.spec.chrome?.title).toBe('Temporary change');
      expect(harness.state().history.past.map(({ label }) => label)).toEqual([
        'Assistant: Set the title to “Temporary change”',
      ]);
      expect(session.view().undoReplyId).toBeUndefined();
      expectTranscript(session, [
        { role: 'you', text: 'Change the title' },
        {
          role: 'assistant',
          text: '',
          changes: [
            {
              operation: 'text.set',
              label: 'Set the title to “Temporary change”',
              ref: 'chrome:title',
            },
          ],
          status: 'failed',
          ...(failure === 'failed'
            ? {
                error: 'It couldn’t finish: a chart change kept failing.',
                detail: ANNOTATION_TEXT_REFUSAL,
              }
            : { error: UNEXPECTED_STOP_COPY }),
          retryable: true,
        },
      ]);
    });
  }

  it('refuses undo and suggestions in viewer tabs without changing history', async () => {
    const harness = liveEditorDeps(assistantChart());
    let turn = 0;
    let suggesting = false;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(
        (suggesting ? suggestTitleRecording : setTitleRecording).exchanges[turn++],
        signal,
      );
    });
    const session = await connectedSession(harness);
    session.send('Update title');
    await expect.poll(() => session.view().running).toBe(false);
    const replyId = session.view().undoReplyId;
    if (!replyId) throw new Error('Expected undo target.');
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();
    const historyBefore = structuredClone(harness.state().history);
    expect(session.undo(replyId)).toBe(false);
    expect(harness.state().history).toEqual(historyBefore);
    harness.dispatch({ type: 'chartLockGained' });
    turn = 0;
    suggesting = true;
    session.send('Suggest a title');
    await expect.poll(() => session.view().running).toBe(false);
    const suggestions = session.view().suggestions;
    expect(suggestions).toEqual({
      replyId: session.view().transcript.entries.at(-1)?.id,
      field: 'title',
      options: ['Revenue by company', 'Big Tech revenue'],
    });
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();
    const beforeSuggestion = structuredClone(harness.state().history);
    const stateBeforeSuggestion = structuredClone(harness.state());
    session.applySuggestion('Revenue by company');
    expect(harness.state().history).toEqual(beforeSuggestion);
    expect(harness.state()).toEqual(stateBeforeSuggestion);
    expect(session.view().suggestions).toEqual(suggestions);
  });
});

it('restores size review limits for Edit request and retry after reopening', async () => {
  const { bodies } = stubCustomModel([
    () => Response.json({ error: { message: 'Invalid request' } }, { status: 400 }),
    () => modelText('Checked.'),
  ]);
  const harness = liveEditorDeps(assistantChart());
  const session = await connectedSession(harness);
  const text = 'Move the legend below';
  session.send(text, { reviewSizes: true });
  await expect.poll(() => session.view().running).toBe(false);
  const saved = harness.savedRecords.at(-1);
  if (!saved) throw Error('Expected a saved size review.');
  session.replaceRecord(saved);
  const answer = session.view().transcript.entries.at(-1);
  if (answer?.role !== 'assistant' || answer.status !== 'providerError')
    throw Error('Expected a failed size review.');
  expect(session.failedRequest()).toEqual({ text, context: { reviewSizes: true } });
  session.retry(answer.id);
  await expect.poll(() => session.view().running).toBe(false);
  expect(bodies[1].tools).toEqual(bodies[0].tools);
  expect(bodies[1].tools.map((tool) => tool.function.name)).not.toContain('text_set');
});
