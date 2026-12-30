/** Exercises the exact copy the assistant shows for reply endings, provider errors and failing tools. */

import { ProviderError } from '@openstudio/assistant/model-client';
import error500Recording from '@openstudio/assistant/test/recordings/openai/acceptance-http-500.json';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import error429Recording from '@openstudio/assistant/test/recordings/openai/error-429.json';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import error402Recording from '@openstudio/assistant/test/recordings/openrouter/error-402.json';
import { deleteDB } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import { connectCopy, endingCopy, endingDetail, UNEXPECTED_STOP_COPY } from './assistant-copy';
import { createAssistantSession } from './assistant-session';
import {
  CUSTOM_BASE_URL,
  type EntryWithoutId,
  expectTranscript,
  liveEditorDeps,
  registerSessionCleanup,
  replayExchange,
  stubProviderFetch,
  TEST_KEY,
  TEST_MODEL,
} from './assistant-session.test-support';
import { KEYS_DATABASE } from './keys/vault-names';

describe('assistant-copy', () => {
  it('maps reply endings and provider errors to exact RFC copy with provider labels', () => {
    expect(endingCopy({ kind: 'done' }, 'openrouter')).toBeUndefined();
    expect(endingCopy({ kind: 'stopped' }, 'openai')).toBe(
      'Stopped. Changes so far are one undo step.',
    );
    expect(endingCopy({ kind: 'refused' }, 'anthropic')).toBe(
      'The model declined this request. Rephrase it, or make the change by hand.',
    );
    expect(
      endingCopy(
        { kind: 'providerError', error: new ProviderError('credit', 'openrouter', 'Out') },
        'openrouter',
      ),
    ).toBe('OpenRouter declined the request: out of credit. Add credit or choose another model.');
    expect(
      endingCopy(
        { kind: 'providerError', error: new ProviderError('rateLimit', 'openai', 'RPM') },
        'openai',
      ),
    ).toBe(
      'OpenAI declined the request: rate limited. Try again in a minute, or choose another model.',
    );
    expect(
      endingCopy(
        { kind: 'providerError', error: new ProviderError('overloaded', 'anthropic', '529') },
        'anthropic',
      ),
    ).toBe('Anthropic is not answering right now. Try again in a minute, or choose another model.');
    expect(
      endingCopy(
        { kind: 'providerError', error: new ProviderError('contextLength', 'gemini', 'Long') },
        'gemini',
        true,
      ),
    ).toBe('This request is too large for the model. Turn off rows, or choose a larger model.');
    expect(
      endingCopy(
        { kind: 'providerError', error: new ProviderError('auth', 'openrouter', 'Revoked') },
        'openrouter',
      ),
    ).toBe('OpenRouter no longer accepts this key. Sign in again or paste a new key.');
  });

  it('names the failing tool in plain words and keeps the exact refusal as detail', () => {
    const message = '“transforms[0].filter” has 2 tests (gt, lt) and a filter holds one.';
    expect(
      [
        'compute_rows',
        'compare_values',
        'render_chart',
        'revise_opendata',
        'suggest_text',
        'text_set',
        'unknown',
      ].map((operation) => [
        endingCopy({ kind: 'failed', operation, message }, 'openrouter'),
        endingDetail({ kind: 'failed', operation, message }),
      ]),
    ).toEqual([
      [
        'The calculation kept failing. Check the columns and try again.',
        { detail: message, retryable: true },
      ],
      [
        'The comparison kept failing. Check the columns and try again.',
        { detail: message, retryable: true },
      ],
      ['The assistant couldn’t draw the chart for review.', { detail: message, retryable: true }],
      ['The assistant couldn’t request new data.', { detail: message, retryable: true }],
      ['It couldn’t finish: its suggestions kept failing.', { detail: message, retryable: true }],
      ['It couldn’t finish: a chart change kept failing.', { detail: message, retryable: true }],
      ['The assistant couldn’t complete this request.', { detail: message, retryable: true }],
    ]);
    expect(
      (
        [
          'rateLimit',
          'overloaded',
          'network',
          'badRequest',
          'credit',
          'auth',
          'contextLength',
        ] as const
      ).map(
        (kind) =>
          endingDetail({
            kind: 'providerError',
            error: new ProviderError(kind, 'openrouter', 'Said no'),
          }).retryable,
      ),
    ).toEqual([true, true, true, true, false, false, false]);
    expect(endingDetail({ kind: 'stopped' })).toEqual({});
    expect(endingDetail({ kind: 'refused' })).toEqual({});
    expect(endingDetail({ kind: 'limit', which: 'turns' })).toEqual({});
  });

  it('maps connect failures to exact RFC and endpoint copy', () => {
    expect(
      connectCopy(
        new ProviderError('auth', 'openai', 'Incorrect API key provided.', 401),
        'openai',
      ),
    ).toBe(
      'OpenAI refused this key: “Incorrect API key provided.” Check that you copied all of it.',
    );
    expect(
      connectCopy(
        new ProviderError('network', 'custom', 'Failed to fetch'),
        'custom',
        CUSTOM_BASE_URL,
      ),
    ).toBe(
      'assistant.test did not answer this page. It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.',
    );
  });
});

describe('createAssistantSession', () => {
  it('keeps the reply’s changes, shows the fixed sentence, and logs once without key, body or rows on unexpected failure', async () => {
    await deleteDB(KEYS_DATABASE);
    const initial = assistantChart();
    const harness = liveEditorDeps(initial);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => errors.mockRestore());
    let chatTurn = 0;

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      chatTurn += 1;
      if (chatTurn === 1) return replayExchange(setTitleRecording.exchanges[0], signal);
      const crashing = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.error(new Error('Stream crashed unexpectedly'));
        },
      });
      return new Response(crashing, {
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      });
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
    session.setSendRows(true);
    session.send('Rename the title');

    await expect.poll(() => session.view().running).toBe(false);
    expect(harness.state().history.present.spec.chrome?.title).toBe('Assistant title');
    const reply = session.view().transcript.entries[1];
    expect(session.view().undoReplyId).toBe(reply.id);
    expectTranscript(session, [
      { role: 'you', text: 'Rename the title' },
      {
        role: 'assistant',
        text: '',
        changes: [
          {
            operation: 'text.set',
            label: 'Set the title to “Assistant title”',
            ref: 'chrome:title',
          },
        ],
        status: 'failed',
        error: UNEXPECTED_STOP_COPY,
        retryable: true,
      },
    ]);
    expect(session.undo(reply.id)).toBe(true);
    expect(harness.state().history.present).toEqual(initial);
    expect(errors.mock.calls).toEqual([
      [
        'Assistant reply failed unexpectedly.',
        { provider: 'custom', model: TEST_MODEL, errorClass: 'Error' },
      ],
    ]);
  });

  it('shows exact RFC copy for 402, 429 and 500 endings', async () => {
    await deleteDB(KEYS_DATABASE);
    const recordedErrors = [
      {
        exchange: error402Recording.exchanges[0],
        expected:
          'Custom endpoint declined the request: out of credit. Add credit or choose another model.',
        detail:
          'Your account or API key has insufficient credits. Add more credits and retry the request.',
      },
      {
        exchange: error429Recording.exchanges[0],
        expected:
          'Custom endpoint declined the request: rate limited. Try again in a minute, or choose another model.',
        detail:
          'Rate limit reached for requests-per-minute (RPM) on model gpt-6.1-sol: Limit 500, Used 501, Requested 1. Please try again in 120ms.',
        retryable: true,
      },
      {
        exchange: error500Recording.exchanges[0],
        expected:
          'Custom endpoint is not answering right now. Try again in a minute, or choose another model.',
        detail: 'Provider refused this request',
        retryable: true,
      },
    ];
    let errorIndex = 0;

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      const next = recordedErrors[errorIndex];
      errorIndex += 1;
      return replayExchange(next.exchange, signal);
    });

    const harness = liveEditorDeps(assistantChart());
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

    const entries: EntryWithoutId[] = [];
    for (const [index, entry] of recordedErrors.entries()) {
      session.send(`Request ${index + 1}`);
      await expect.poll(() => session.view().running).toBe(false);
      entries.push(
        { role: 'you', text: `Request ${index + 1}` },
        {
          role: 'assistant',
          text: '',
          changes: [],
          status: 'providerError',
          error: entry.expected,
          detail: entry.detail,
          ...(entry.retryable ? { retryable: true } : {}),
        },
      );
      expectTranscript(session, entries);
    }
  });
});
