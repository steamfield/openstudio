/** Exercises assistant-copy, assistant-session and useAssistant against real editor state, storage and provider adapters. */

import { SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import { ProviderError } from '@openstudio/assistant/model-client';
import anthropicModels from '@openstudio/assistant/test/recordings/anthropic/acceptance-models.json';
import anthropicText from '@openstudio/assistant/test/recordings/anthropic/text.json';
import geminiModels from '@openstudio/assistant/test/recordings/gemini/acceptance-models.json';
import geminiText from '@openstudio/assistant/test/recordings/gemini/text.json';
import error500Recording from '@openstudio/assistant/test/recordings/openai/acceptance-http-500.json';
import key401Recording from '@openstudio/assistant/test/recordings/openai/acceptance-key-401.json';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import error429Recording from '@openstudio/assistant/test/recordings/openai/error-429.json';
import addMoveTypeRecording from '@openstudio/assistant/test/recordings/openai/session-add-move-type.json';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import suggestTitleRecording from '@openstudio/assistant/test/recordings/openai/session-suggest-title.json';
import twiceFailedRecording from '@openstudio/assistant/test/recordings/openai/session-twice-failed.json';
import twoParallelCallsRecording from '@openstudio/assistant/test/recordings/openai/two-parallel-calls.json';
import error402Recording from '@openstudio/assistant/test/recordings/openrouter/error-402.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { importDelimited } from '@openstudio/core/document';
import { newProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB, openDB } from 'idb';
import { useEffect, useRef } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash, DEFAULT_ROUTE } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import { openChart } from '../charts/chart-session';
import { createCommands } from '../editor/commands/commands';
import { type EditorApi, EditorProvider, useEditor } from '../editor/EditorProvider';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../editor/state/state';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { holdAutosave } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { commandDeps } from '../test/command-deps';
import { connectCopy, endingCopy, endingDetail, UNEXPECTED_STOP_COPY } from './assistant-copy';
import { buildTurnMessage } from './assistant-preview';
import {
  type AssistantSession,
  type AssistantView,
  createAssistantSession,
  type SentPreview,
} from './assistant-session';
import { useKeyPresent } from './key-present';
import { forgetKey, getKey, keepKey, keyLines } from './keys/vault';
import { KEYS_DATABASE } from './keys/vault-names';
import { useAssistant } from './useAssistant';

const CUSTOM_BASE_URL = 'http://assistant.test/v1';
const TEST_KEY = 'sk-or-v1-test0000';
const TEST_MODEL = 'gpt-6.1-sol';
const SECOND_MODEL = 'untested-model';

interface CapturedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

type FetchResponder = (
  request: CapturedRequest,
  signal: AbortSignal,
) => Response | Promise<Response>;

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

function replayExchange(
  exchange: RecordedExchange,
  signal?: AbortSignal,
  replacements?: Record<string, string>,
): Response {
  const frames = exchange.events.map(({ frame }) => {
    if (!replacements) return frame;
    let next = frame;
    for (const [token, value] of Object.entries(replacements)) {
      next = next.replaceAll(token, value);
    }
    return next;
  });
  const response = sseResponse(frames, exchange.status, signal);
  if (exchange.status < 400 && frames[0]?.trimStart().startsWith('{')) {
    return new Response(response.body, {
      status: response.status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }
  return response;
}

function createHeldStreamResponse(signal: AbortSignal): {
  response: Response;
  aborted: Promise<void>;
} {
  const aborted = Promise.withResolvers<void>();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const onAbort = () => {
        aborted.resolve();
        try {
          controller.error(abortError(signal));
        } catch {
          // Stream may already be closed.
        }
      };
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    },
  });
  return {
    response: new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    }),
    aborted: aborted.promise,
  };
}

function stubProviderFetch(responder: FetchResponder) {
  const originalFetch = globalThis.fetch;
  const requests: CapturedRequest[] = [];
  const stub: typeof globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    // Keep same-origin Vitest/local-server requests untouched.
    if (url.origin === location.origin) return originalFetch(input, init);
    if (req.signal.aborted) throw abortError(req.signal);
    const headers: Record<string, string> = {};
    req.headers.forEach((value, name) => {
      headers[name.toLowerCase()] = value;
    });
    const rawBody = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
    let body: unknown;
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = rawBody;
      }
    }
    const captured: CapturedRequest = { url: req.url, method: req.method, headers, body };
    requests.push(captured);
    return responder(captured, req.signal);
  };
  vi.stubGlobal('fetch', stub);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return { requests };
}

function liveEditorDeps(project: StudioProject) {
  let state: EditorState = {
    ...initialEditorState(),
    history: { past: [], present: project, future: [] },
  };
  const actions: EditorAction[] = [];
  const savedRecords: AssistantRecord[] = [];
  const deps = commandDeps({
    getState: () => state,
    dispatch(action) {
      actions.push(action);
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  return {
    deps,
    commands: createCommands(deps),
    actions,
    savedRecords,
    state: () => state,
    dispatch(action: EditorAction) {
      actions.push(action);
      state = editorReducer(state, action);
    },
    saveRecord(record: AssistantRecord) {
      savedRecords.push(record);
      state = editorReducer(state, { type: 'assistantRecordChanged', record });
    },
  };
}

/** The user message text send() builds for a request, rows off and nothing selected. */
function userText(project: StudioProject, request: string): string {
  return buildTurnMessage(project, false, request).text;
}

function firstNoteId(project: StudioProject): string {
  const id = chartOf(project.spec)?.annotations?.[0]?.id;
  if (!id) throw new Error('Expected an annotation with an id.');
  return id;
}

function setHash(hash: string): void {
  const url = new URL(location.href);
  url.hash = hash;
  history.replaceState(null, '', url);
}

async function resetBrowserStorage(): Promise<void> {
  await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB), deleteDB(KEYS_DATABASE)]);
  localStorage.clear();
}

function registerSessionCleanup(session: AssistantSession): void {
  onTestFinished(async () => {
    session.dispose();
    await session.forget();
    await deleteDB(KEYS_DATABASE);
  });
}

function AssistantHarness({
  onReady,
}: {
  onReady(api: { editor: EditorApi; view: AssistantView; session: AssistantSession }): void;
}) {
  const editor = useEditor();
  const { view, session } = useAssistant();
  const latest = useRef(onReady);
  latest.current = onReady;
  useEffect(() => {
    latest.current({ editor, view, session });
  }, [editor, view, session]);
  return (
    <div>
      <p>Rows: {view.sendRows ? 'on' : 'off'}</p>
      <p>Entries: {view.transcript.entries.length}</p>
      <p>ReadOnly: {view.readOnly ? 'yes' : 'no'}</p>
      <p>Save: {editor.saveBadge.label}</p>
    </div>
  );
}

const STOPPED_COPY = 'Stopped. Changes so far are one undo step.';
const ANNOTATION_TEXT_REFUSAL = 'Enter text for the annotation.';

/** The preview's request body as sent, failing the test when the preview has none. */
function sentBody(preview: SentPreview): { model: string; messages: unknown[] } {
  if (preview.body === undefined) throw new Error('Expected the preview to carry a body.');
  return JSON.parse(preview.body);
}

function crashingStream(): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('Stream crashed unexpectedly'));
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
  );
}

type EntryWithoutId =
  | { role: 'you'; text: string; context?: string }
  | {
      role: 'assistant';
      text: string;
      changes: { operation: string; label: string; ref?: string }[];
      status: string;
      error?: string;
      detail?: string;
      retryable?: boolean;
    }
  | { role: 'divider'; text: string };

function expectTranscript(session: AssistantSession, entries: EntryWithoutId[]): void {
  expect(session.view().transcript.entries).toEqual(
    entries.map((entry, index) => ({
      ...entry,
      id: session.view().transcript.entries[index]?.id,
    })),
  );
}

async function connectedSession(
  harness: ReturnType<typeof liveEditorDeps>,
): Promise<AssistantSession> {
  await deleteDB(KEYS_DATABASE);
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
  return session;
}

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
      ['compute_rows', 'suggest_text', 'text_set'].map((operation) => [
        endingCopy({ kind: 'failed', operation, message }, 'openrouter'),
        endingDetail({ kind: 'failed', operation, message }),
      ]),
    ).toEqual([
      ['It couldn’t finish: its data query kept failing.', { detail: message, retryable: true }],
      ['It couldn’t finish: its suggestions kept failing.', { detail: message, retryable: true }],
      ['It couldn’t finish: a chart change kept failing.', { detail: message, retryable: true }],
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

  it('applies three calls as one undo entry, closes the edit group, and undoes in one step', async () => {
    await deleteDB(KEYS_DATABASE);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveEditorDeps(initial);
    let chatTurn = 0;

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      const exchange = addMoveTypeRecording.exchanges[chatTurn];
      chatTurn += 1;
      const replacements =
        chatTurn === 2 ? { __NOTE_ID__: firstNoteId(harness.state().history.present) } : undefined;
      return replayExchange(exchange, signal, replacements);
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
    session.send('Add a Peak note, move it down, and switch to stacked area');

    await expect.poll(() => session.view().running).toBe(false);
    const view = session.view();
    expect(view.transcript.entries).toHaveLength(2);
    const replyEntry = view.transcript.entries[1];
    expect(replyEntry.role).toBe('assistant');
    if (replyEntry.role !== 'assistant') throw new Error('Expected assistant entry.');
    expectTranscript(session, [
      { role: 'you', text: 'Add a Peak note, move it down, and switch to stacked area' },
      {
        role: 'assistant',
        text: 'Added and moved the note, then switched to stacked area.',
        status: 'done',
        changes: [
          {
            operation: 'annotation.add',
            label: 'Add the note “Peak”',
            ref: `annotation:${firstNoteId(harness.state().history.present)}`,
          },
          {
            operation: 'annotation.update',
            label: 'Move the note “Peak”',
            ref: `annotation:${firstNoteId(harness.state().history.present)}`,
          },
          { operation: 'chartType.choose', label: 'Change chart type to Stacked area' },
        ],
      },
    ]);
    expect(view.costUsd).toBe(0.0042);
    expect(view.undoReplyId).toBe(replyEntry.id);
    expect(harness.state().history.group).toBeUndefined();
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);
    expect(harness.actions.filter((action) => action.type === 'editGroupClosed')).toEqual([
      { type: 'editGroupClosed', group: `assistant:${replyEntry.id}` },
    ]);
    expect(harness.state().history.present.chartType).toBe('stacked-area');

    expect(session.undo(replyEntry.id)).toBe(true);
    expect(harness.state().history.present).toEqual(initial);
    expect(session.view().undoReplyId).toBeUndefined();
    expect(session.undo(replyEntry.id)).toBe(false);
  });

  it('refuses session.undo(replyId) and keeps the manual edit when a manual edit follows a settled reply', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    let chatTurn = 0;

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      const exchange = setTitleRecording.exchanges[chatTurn];
      chatTurn += 1;
      return replayExchange(exchange, signal);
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
    session.send('Update the title');

    await expect.poll(() => session.view().running).toBe(false);
    const replyId = session.view().undoReplyId;
    expect(replyId).toBeDefined();
    if (!replyId) throw new Error('Expected undoReplyId after settled reply.');

    expect(
      harness.commands.apply({
        name: 'text.set',
        input: { key: 'title', text: 'Manual follow-up' },
      }),
    ).toBe(true);
    const afterManual = harness.state().history.present;

    expect(session.view().undoReplyId).toBeUndefined();
    expect(session.undo(replyId)).toBe(false);
    expect(harness.state().history.present).toBe(afterManual);
    expect(harness.state().history.present.spec.chrome?.title).toBe('Manual follow-up');
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Set the title to “Assistant title”',
      'Set the title to “Manual follow-up”',
    ]);
  });

  it('stops a held reply on a manual edit and keeps earlier assistant changes as one entry', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    let chatTurn = 0;
    let held: ReturnType<typeof createHeldStreamResponse> | null = null;

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      chatTurn += 1;
      if (chatTurn === 1) return replayExchange(addMoveTypeRecording.exchanges[0], signal);
      held = createHeldStreamResponse(signal);
      return held.response;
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
    session.send('Add a Peak note and refine it');

    await expect.poll(() => held !== null).toBe(true);
    expect(session.view().running).toBe(true);

    expect(
      harness.commands.apply({ name: 'text.set', input: { key: 'title', text: 'Manual edit' } }),
    ).toBe(true);
    session.editorChanged();

    await expect.poll(() => session.view().running).toBe(false);
    expectTranscript(session, [
      { role: 'you', text: 'Add a Peak note and refine it' },
      {
        role: 'assistant',
        text: '',
        status: 'stopped',
        error: STOPPED_COPY,
        changes: [
          {
            operation: 'annotation.add',
            label: 'Add the note “Peak”',
            ref: `annotation:${firstNoteId(harness.state().history.present)}`,
          },
        ],
      },
    ]);
    expect(session.view().undoReplyId).toBeUndefined();
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
      'Set the title to “Manual edit”',
    ]);
  });

  it('stops a held reply on stop() and keeps its changes as one undoable entry', async () => {
    await deleteDB(KEYS_DATABASE);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveEditorDeps(initial);
    let chatTurn = 0;
    let held: ReturnType<typeof createHeldStreamResponse> | null = null;

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      chatTurn += 1;
      if (chatTurn === 1) return replayExchange(addMoveTypeRecording.exchanges[0], signal);
      held = createHeldStreamResponse(signal);
      return held.response;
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
    session.send('Add a Peak note');

    await expect.poll(() => held !== null).toBe(true);
    session.stop();
    session.editorChanged();

    await expect.poll(() => session.view().running).toBe(false);
    const reply = session.view().transcript.entries[1];
    expectTranscript(session, [
      { role: 'you', text: 'Add a Peak note' },
      {
        role: 'assistant',
        text: '',
        status: 'stopped',
        error: STOPPED_COPY,
        changes: [
          {
            operation: 'annotation.add',
            label: 'Add the note “Peak”',
            ref: `annotation:${firstNoteId(harness.state().history.present)}`,
          },
        ],
      },
    ]);
    expect(session.view().undoReplyId).toBe(reply.id);
    expect(session.undo(reply.id)).toBe(true);
    expect(harness.state().history.present).toEqual(initial);
  });

  it('keeps earlier changes, names the failing tool and tells the model when an operation repeats its refusal', async () => {
    await deleteDB(KEYS_DATABASE);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveEditorDeps(initial);
    let chatTurn = 0;

    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      // The changed empty-note input still produces the same refusal, ending on the second turn.
      const exchange = twiceFailedRecording.exchanges[Math.min(chatTurn, 1)];
      chatTurn += 1;
      return replayExchange(exchange, signal);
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
    session.send('Set the title and add an empty note');

    await expect.poll(() => session.view().running).toBe(false);
    expect(chatTurn).toBe(2);
    expect(harness.state().history.present.spec.chrome?.title).toBe('Temporary change');
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Set the title to “Temporary change”',
    ]);
    const reply = session.view().transcript.entries[1];
    expect(session.view().undoReplyId).toBe(reply.id);
    expectTranscript(session, [
      { role: 'you', text: 'Set the title and add an empty note' },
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
        error: 'It couldn’t finish: a chart change kept failing.',
        detail: ANNOTATION_TEXT_REFUSAL,
        retryable: true,
      },
    ]);

    // The next request carries the failed one and a note naming the failure and the kept change.
    const afterFailure = harness.state().history.present;
    const sentBefore = requests.length;
    session.send('Try again');
    await expect.poll(() => session.view().running).toBe(false);
    const body = requests[sentBefore]?.body as { messages: unknown[] };
    expect(body.messages.slice(1)).toEqual([
      { role: 'user', content: userText(initial, 'Set the title and add an empty note') },
      {
        role: 'assistant',
        content:
          '[This reply ended before it finished: annotation_add kept failing; its last error was: Enter text for the annotation.. These changes were applied and kept: Set the title to “Temporary change”.]',
      },
      { role: 'user', content: userText(afterFailure, 'Try again') },
    ]);
  });

  describe('early-ending note after undo and redo', () => {
    const FAILING_REQUEST = 'Set the title and add an empty note';
    const NEXT_REQUEST = 'Anything else?';
    const FAILURE =
      'annotation_add kept failing; its last error was: Enter text for the annotation.';
    const UNDONE_NOTE = `[This reply ended before it finished: ${FAILURE}. These changes were applied, then the author undid them: Set the title to “Temporary change”.]`;
    const KEPT_NOTE = `[This reply ended before it finished: ${FAILURE}. These changes were applied and kept: Set the title to “Temporary change”.]`;

    /** Sends a request whose reply sets the title, then repeats one refusal, and waits for it. */
    async function failedReply() {
      const initial = newProject(structuredClone(revenueSpec));
      const harness = liveEditorDeps(initial);
      let chatTurn = 0;
      const { requests } = stubProviderFetch((request, signal) => {
        if (request.url.endsWith('/models'))
          return replayExchange(modelsRecording.exchanges[0], signal);
        chatTurn += 1;
        if (chatTurn <= 2)
          return replayExchange(twiceFailedRecording.exchanges[chatTurn - 1], signal);
        return sseResponse(
          [
            `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Nothing to do.' }, finish_reason: null }] })}\n\n`,
            'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
          ],
          200,
          signal,
        );
      });
      const session = await connectedSession(harness);
      session.send(FAILING_REQUEST);
      await expect.poll(() => session.view().running).toBe(false);
      const reply = session.view().transcript.entries[1];
      expect(session.view().undoReplyId).toBe(reply?.id);
      expect(harness.state().history.present.spec.chrome?.title).toBe('Temporary change');
      return { initial, harness, session, replyId: reply?.id ?? '', requests };
    }

    /** Sends the next request and returns the messages it sent after the system prompt. */
    async function nextMessages(
      session: AssistantSession,
      requests: CapturedRequest[],
    ): Promise<unknown[]> {
      session.send(NEXT_REQUEST);
      await expect.poll(() => session.view().running).toBe(false);
      const chats = requests.filter((request) => request.method === 'POST');
      expect(chats).toHaveLength(3);
      return (chats[2]?.body as { messages: unknown[] }).messages.slice(1);
    }

    /** The editor's Undo or Redo, followed by the change notice `useAssistant` sends the session. */
    function stepEditorHistory(
      harness: ReturnType<typeof liveEditorDeps>,
      session: AssistantSession,
      type: 'undone' | 'redone',
    ): void {
      harness.dispatch({ type });
      session.editorChanged();
    }

    it('Undo on a failed reply tells the next request its changes were undone', async () => {
      const { initial, harness, session, replyId, requests } = await failedReply();
      expect(session.undo(replyId)).toBe(true);
      expect(harness.state().history.present).toEqual(initial);
      expect(await nextMessages(session, requests)).toEqual([
        { role: 'user', content: userText(initial, FAILING_REQUEST) },
        { role: 'assistant', content: UNDONE_NOTE },
        { role: 'user', content: userText(initial, NEXT_REQUEST) },
      ]);
    });

    it('the editor’s Undo on a failed reply retires its Undo and tells the next request its changes were undone', async () => {
      const { initial, harness, session, requests } = await failedReply();
      stepEditorHistory(harness, session, 'undone');
      expect(harness.state().history.present).toEqual(initial);
      expect(session.view().undoReplyId).toBeUndefined();
      expect(await nextMessages(session, requests)).toEqual([
        { role: 'user', content: userText(initial, FAILING_REQUEST) },
        { role: 'assistant', content: UNDONE_NOTE },
        { role: 'user', content: userText(initial, NEXT_REQUEST) },
      ]);
    });

    it('redoing an undone failed reply tells the next request its changes were kept', async () => {
      const { initial, harness, session, replyId, requests } = await failedReply();
      const failedProject = harness.state().history.present;
      expect(session.undo(replyId)).toBe(true);
      expect(harness.state().history.present).toEqual(initial);
      stepEditorHistory(harness, session, 'redone');
      expect(harness.state().history.present).toBe(failedProject);
      expect(await nextMessages(session, requests)).toEqual([
        { role: 'user', content: userText(initial, FAILING_REQUEST) },
        { role: 'assistant', content: KEPT_NOTE },
        { role: 'user', content: userText(failedProject, NEXT_REQUEST) },
      ]);
    });
  });

  it('keeps the reply’s changes, shows the fixed sentence, and logs once without key, body or rows on unexpected failure', async () => {
    await deleteDB(KEYS_DATABASE);
    const initial = newProject(structuredClone(revenueSpec));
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

  it('builds preview matching the exact request body sent to fetch without the key', async () => {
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

    const prompt = 'Highlight Amazon';
    const context = { selected: 'series:Amazon' };
    const preview = session.preview(prompt, context);
    expect(preview.parts.map((part) => part.label)).toEqual([
      'Your words',
      'The chart',
      'Columns',
      'Rows',
      'Tools',
    ]);
    expect(preview.body).not.toContain(TEST_KEY);

    session.send(prompt, context);
    await expect.poll(() => session.view().running).toBe(false);

    const sent = requests.find((request) => request.url.endsWith('/chat/completions'));
    expect(sent).toBeDefined();
    expect(sentBody(preview)).toEqual(sent?.body);
    expect(sent?.headers.authorization).toBe(`Bearer ${TEST_KEY}`);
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

  it('ignores a request of only whitespace without sending anything', async () => {
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      throw new Error(`Unexpected request: ${request.url}`);
    });
    const session = await connectedSession(harness);

    const requestsBeforeEmpty = requests.length;
    session.send('   \n\t  ');
    expect(session.view().running).toBe(false);
    expect(session.view().transcript).toEqual({ entries: [] });
    expect(requests.length).toBe(requestsBeforeEmpty);
  });

  it('applying a suggested title sets it and clears the suggestions', async () => {
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    let chatTurn = 0;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(suggestTitleRecording.exchanges[chatTurn++], signal);
    });
    const session = await connectedSession(harness);

    session.send('Suggest a title');
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().suggestions).toMatchObject({
      field: 'title',
      options: ['Revenue by company', 'Big Tech revenue'],
    });
    session.applySuggestion('Revenue by company');
    expect(harness.state().history.present.spec.chrome?.title).toBe('Revenue by company');
    expect(session.view().suggestions).toBeUndefined();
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

  it('aborts a held reply when the chart lock is lost', async () => {
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    let held: ReturnType<typeof createHeldStreamResponse> | undefined;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      held = createHeldStreamResponse(signal);
      return held.response;
    });
    const session = await connectedSession(harness);
    session.send('Long edit while lock drops');
    await expect.poll(() => held !== undefined).toBe(true);
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();
    await expect.poll(() => session.view().running).toBe(false);
    expectTranscript(session, [
      { role: 'you', text: 'Long edit while lock drops' },
      { role: 'assistant', text: '', changes: [], status: 'stopped', error: STOPPED_COPY },
    ]);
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

  it('resets editor assistant state on chartOpened and imported while keeping it on outsideChartChanged', () => {
    const first = newProject(structuredClone(revenueSpec));
    const outside = newProject({
      ...structuredClone(revenueSpec),
      chrome: { ...revenueSpec.chrome, title: 'Updated outside' },
    });
    const record: AssistantRecord = {
      sendRows: true,
      transcript: { entries: [{ role: 'you', id: 'u1', text: 'Keep me' }] },
    };

    const opened = editorReducer(initialEditorState(), {
      type: 'chartOpened',
      project: first,
      revision: 1,
      assistant: record,
    });
    expect(opened.assistant).toEqual(record);
    expect(opened.autosaveArmed).toBe(false);

    const afterOutside = editorReducer(opened, {
      type: 'outsideChartChanged',
      project: outside,
      base: first,
    });
    expect(afterOutside.assistant).toEqual(record);

    const updated: AssistantRecord = {
      sendRows: false,
      transcript: { entries: [{ role: 'you', id: 'u2', text: 'Changed' }] },
    };
    const changed = editorReducer(afterOutside, {
      type: 'assistantRecordChanged',
      record: updated,
    });
    expect(changed.assistant).toEqual(updated);
    expect(changed.autosaveArmed).toBe(true);
    expect(changed.unsavedSince).not.toBeNull();

    const viewer = editorReducer(changed, { type: 'chartLockLost' });
    expect(editorReducer(viewer, { type: 'assistantRecordChanged', record })).toBe(viewer);

    expect(editorReducer(changed, { type: 'imported' }).assistant).toBeNull();
    expect(
      editorReducer(changed, { type: 'chartOpened', project: first, revision: 2 }).assistant,
    ).toBeNull();
  });
});

describe('session review regressions', () => {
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
      'Stopped at the 40-edit limit. Changes so far are one undo step.',
    );
    expect(endingCopy({ kind: 'limit', which: 'turns' }, 'custom')).toBe(
      'Stopped at the 20-round limit. Changes so far are one undo step.',
    );
    expect(endingCopy({ kind: 'limit', which: 'maxTokens' }, 'custom')).toBe(
      'Stopped at the answer length limit. Changes so far are one undo step.',
    );
  });

  for (const provider of ['anthropic', 'gemini'] as const) {
    it(`matches the ${provider} preview to its actual SDK wire body`, async () => {
      await deleteDB(KEYS_DATABASE);
      const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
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
    const session = await connectedSession(
      liveEditorDeps(newProject(structuredClone(revenueSpec))),
    );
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
    const session = await connectedSession(
      liveEditorDeps(newProject(structuredClone(revenueSpec))),
    );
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
      const session = await connectedSession(
        liveEditorDeps(newProject(structuredClone(revenueSpec))),
      );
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
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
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
    const session = await connectedSession(
      liveEditorDeps(newProject(structuredClone(revenueSpec))),
    );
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
    const session = await connectedSession(
      liveEditorDeps(newProject(structuredClone(revenueSpec))),
    );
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
      const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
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
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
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

describe('fix-review regressions', () => {
  it('keeps the failed copy when an operation repeats its refusal before any change', async () => {
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const initialHistory = harness.state().history;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      // Two identical empty-note refusals end the reply without applying a change.
      return replayExchange(twiceFailedRecording.exchanges[1], signal);
    });
    const session = await connectedSession(harness);
    session.send('Add an empty note');
    await expect.poll(() => session.view().running).toBe(false);
    expect(harness.state().history).toEqual(initialHistory);
    expectTranscript(session, [
      { role: 'you', text: 'Add an empty note' },
      {
        role: 'assistant',
        text: '',
        changes: [],
        status: 'failed',
        error: 'It couldn’t finish: a chart change kept failing.',
        detail: ANNOTATION_TEXT_REFUSAL,
        retryable: true,
      },
    ]);
  });

  it('keeps the unexpected copy when a reply crashes before any change', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => errors.mockRestore());
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const initialHistory = harness.state().history;
    stubProviderFetch((request, signal) =>
      request.url.endsWith('/models')
        ? replayExchange(modelsRecording.exchanges[0], signal)
        : crashingStream(),
    );
    const session = await connectedSession(harness);
    session.send('Rename the title');
    await expect.poll(() => session.view().running).toBe(false);
    expect(harness.state().history).toEqual(initialHistory);
    expectTranscript(session, [
      { role: 'you', text: 'Rename the title' },
      {
        role: 'assistant',
        text: '',
        changes: [],
        status: 'failed',
        error: UNEXPECTED_STOP_COPY,
        retryable: true,
      },
    ]);
    expect(errors.mock.calls).toEqual([
      [
        'Assistant reply failed unexpectedly.',
        { provider: 'custom', model: TEST_MODEL, errorClass: 'Error' },
      ],
    ]);
  });

  it('starts a new conversation when another provider connects after the key expired', async () => {
    let expired = false;
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      if (expired) {
        expired = false;
        return replayExchange(key401Recording.exchanges[0], signal);
      }
      return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
    });
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const session = await connectedSession(harness);
    session.send('Before expiry');
    await expect.poll(() => session.view().running).toBe(false);
    expired = true;
    session.send('Expired key');
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().connection).toEqual({ state: 'none' });

    await session.connect({
      provider: 'openai',
      key: TEST_KEY,
      model: TEST_MODEL,
      remember: false,
    });
    expectTranscript(session, [
      { role: 'you', text: 'Before expiry' },
      {
        role: 'assistant',
        text: 'Updated the title and y-axis title.',
        changes: [],
        status: 'done',
      },
      { role: 'you', text: 'Expired key' },
      {
        role: 'assistant',
        text: '',
        changes: [],
        status: 'providerError',
        error: 'Custom endpoint no longer accepts this key. Sign in again or paste a new key.',
        detail: 'Provider refused this request',
      },
      { role: 'divider', text: `OpenAI · ${TEST_MODEL}` },
    ]);

    const nextUser = userText(harness.state().history.present, 'After reconnecting');
    session.send('After reconnecting');
    await expect.poll(() => session.view().running).toBe(false);
    const sent = requests.at(-1);
    expect(sent?.url).toBe('https://api.openai.com/v1/chat/completions');
    const body = sent?.body as { model: string; messages: unknown[] };
    expect({ model: body.model, messages: body.messages }).toEqual({
      model: TEST_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: nextUser },
      ],
    });
  });

  it('leaves the body out of a preview made before connecting, then matches the first send', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    const { requests } = stubProviderFetch((request, signal) =>
      replayExchange(
        request.url.endsWith('/models')
          ? modelsRecording.exchanges[0]
          : twoParallelCallsRecording.exchanges[1],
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
    const beforeConnect = session.preview('Describe the chart');
    expect(beforeConnect).toEqual({
      parts: [
        { label: 'Your words', text: 'The request you are writing' },
        { label: 'The chart', text: 'Its settings: type, title, colors, axes, labels and notes' },
        { label: 'Columns', text: beforeConnect.parts[2]?.text },
        { label: 'Rows', text: beforeConnect.parts[3]?.text },
        { label: 'Tools', text: 'Every edit it can make, described so the model can call it' },
      ],
    });

    await session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    const afterConnect = session.preview('Describe the chart');
    expect(afterConnect.parts).toEqual(beforeConnect.parts);
    session.send('Describe the chart');
    await expect.poll(() => session.view().running).toBe(false);
    expect(requests.at(-1)?.body).toEqual(sentBody(afterConnect));
  });
});

describe('useAssistant and editor autosave persistence', () => {
  it('persists transcript and rows switch through autosave and restores them on chart reopen', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
    });

    const seeded = newProject(structuredClone(revenueSpec));
    const { store } = await openStore();
    const meta = recordFor(seeded, null, Date.now());
    await store.put({ meta, body: serializeProject(seeded) });
    setHash(chartHash(meta.id, DEFAULT_ROUTE));

    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected AssistantHarness to be ready.');
      return current;
    };
    const firstRender = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(firstRender.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.poll(() => current !== null).toBe(true);

    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: true,
    });
    ready().session.setSendRows(true);
    ready().session.send('Keep this transcript');
    await expect.poll(() => ready().view.running).toBe(false);
    await expect.element(firstRender.getByText('Rows: on', { exact: true })).toBeVisible();
    await expect.element(firstRender.getByText('Entries: 2', { exact: true })).toBeVisible();

    await expect.element(firstRender.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(firstRender.getByText('Save: Saved', { exact: true })).toBeVisible();

    const stored = await openChart(store, meta.id);
    expect(stored.status).toBe('ready');
    if (stored.status !== 'ready') throw new Error('Expected ready chart.');
    expect(stored.assistant).toEqual({
      sendRows: true,
      transcript: ready().view.transcript,
    });

    await cleanup();
    current = null;

    const reopened = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(reopened.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(reopened.getByText('Rows: on', { exact: true })).toBeVisible();
    await expect.element(reopened.getByText('Entries: 2', { exact: true })).toBeVisible();
    await expect.poll(() => ready().view.connection.state).toBe('connected');
    expect(ready().view.transcript).toEqual(stored.assistant?.transcript);

    await holdChartLock(meta.id, true);
    await expect.element(reopened.getByText('ReadOnly: yes', { exact: true })).toBeVisible();
    await ready().session.forget();
  });

  it('aborts on a keyed chart switch and reopens the stopped transcript', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();
    let heldSignal: AbortSignal | undefined;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      heldSignal = signal;
      return createHeldStreamResponse(signal).response;
    });
    const { store } = await openStore();
    const chartA = newProject(structuredClone(revenueSpec));
    const chartB = newProject(structuredClone(revenueSpec));
    const metaA = recordFor(chartA, null, Date.now());
    const metaB = recordFor(chartB, null, Date.now());
    await store.put({ meta: metaA, body: serializeProject(chartA) });
    await store.put({ meta: metaB, body: serializeProject(chartB) });
    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected assistant.');
      return current;
    };
    const tree = (id: string) => (
      <StoreProvider>
        <EditorProvider key={id} chartId={id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>
    );
    setHash(chartHash(metaA.id, DEFAULT_ROUTE));
    const screen = await render(tree(metaA.id));
    await expect.poll(() => current !== null).toBe(true);
    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    ready().session.send('Held on chart A');
    await expect.poll(() => heldSignal !== undefined).toBe(true);
    const stoppedTranscript = {
      entries: [
        { role: 'you', id: ready().view.transcript.entries[0].id, text: 'Held on chart A' },
        {
          role: 'assistant',
          id: ready().view.transcript.entries[1].id,
          text: '',
          changes: [],
          status: 'stopped',
          error: STOPPED_COPY,
        },
      ],
    };
    current = null;
    setHash(chartHash(metaB.id, DEFAULT_ROUTE));
    await screen.rerender(tree(metaB.id));
    await expect.poll(() => heldSignal?.aborted).toBe(true);
    await expect.poll(() => current !== null).toBe(true);
    expect(ready().view.transcript).toEqual({ entries: [] });
    await expect
      .poll(async () => {
        const saved = await openChart(store, metaA.id);
        return saved.status === 'ready' ? saved.assistant?.transcript : null;
      })
      .toEqual(stoppedTranscript);
    current = null;
    setHash(chartHash(metaA.id, DEFAULT_ROUTE));
    await screen.rerender(tree(metaA.id));
    await expect.poll(() => current !== null).toBe(true);
    expect(ready().view.transcript).toEqual(stoppedTranscript);
    await ready().session.forget();
  });

  it('resets assistant state and clears stored assistant record when replacing rows via import', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
    });

    const seeded = newProject(structuredClone(revenueSpec));
    const { store } = await openStore();
    const meta = recordFor(seeded, null, Date.now());
    await store.put({ meta, body: serializeProject(seeded) });
    setHash(chartHash(meta.id, DEFAULT_ROUTE));

    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected AssistantHarness to be ready.');
      return current;
    };
    const screen = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(screen.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.poll(() => current !== null).toBe(true);

    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    ready().session.setSendRows(true);
    ready().session.send('Saved before import');
    await expect.poll(() => ready().view.running).toBe(false);
    await expect.element(screen.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(screen.getByText('Save: Saved', { exact: true })).toBeVisible();
    expect(await openChart(store, meta.id)).toEqual({
      status: 'ready',
      id: meta.id,
      project: ready().editor.state.history.present,
      revision: (await store.getMeta(meta.id))?.revision,
      assistant: { sendRows: true, transcript: ready().view.transcript },
    });

    const imported = importDelimited(
      'year,company,revenue\n2023,Amazon,575\n2024,Amazon,638\n',
      () => crypto.randomUUID(),
    );
    const result = await ready().editor.importTable(imported, {
      mode: 'replace',
      mapping: { year: 'year', company: 'company', revenue: 'revenue' },
    });
    expect(result).toEqual({ ok: true, value: undefined });

    await expect.element(screen.getByText('Rows: off', { exact: true })).toBeVisible();
    await expect.element(screen.getByText('Entries: 0', { exact: true })).toBeVisible();
    expect(ready().view.sendRows).toBe(false);
    expect(ready().view.transcript).toEqual({ entries: [] });

    await expect.element(screen.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(screen.getByText('Save: Saved', { exact: true })).toBeVisible();

    expect(await openChart(store, meta.id)).toEqual({
      status: 'ready',
      id: meta.id,
      project: ready().editor.state.history.present,
      revision: (await store.getMeta(meta.id))?.revision,
    });
    await ready().session.forget();
  });

  it('keeps the stopped reply after the lock is lost mid-reply and the chart changes outside', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();
    let heldSignal: AbortSignal | undefined;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      heldSignal = signal;
      return createHeldStreamResponse(signal).response;
    });
    const seeded = newProject(structuredClone(revenueSpec));
    const { store } = await openStore();
    const meta = recordFor(seeded, null, Date.now());
    await store.put({ meta, body: serializeProject(seeded) });
    setHash(chartHash(meta.id, DEFAULT_ROUTE));
    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected AssistantHarness to be ready.');
      return current;
    };
    const screen = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(screen.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.poll(() => current !== null).toBe(true);
    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    ready().session.send('Held while the lock drops');
    await expect.poll(() => heldSignal !== undefined).toBe(true);
    await expect.element(screen.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(screen.getByText('Save: Saved', { exact: true })).toBeVisible();

    await holdChartLock(meta.id, true);
    await expect.element(screen.getByText('ReadOnly: yes', { exact: true })).toBeVisible();
    await expect.poll(() => ready().view.running).toBe(false);
    const stopped = {
      entries: [
        {
          role: 'you',
          id: ready().view.transcript.entries[0]?.id,
          text: 'Held while the lock drops',
        },
        {
          role: 'assistant',
          id: ready().view.transcript.entries[1]?.id,
          text: '',
          changes: [],
          status: 'stopped',
          error: STOPPED_COPY,
        },
      ],
    };
    expect(ready().view.transcript).toEqual(stopped);

    const base = ready().editor.state.history.present;
    const outside = newProject({
      ...structuredClone(revenueSpec),
      chrome: { ...revenueSpec.chrome, title: 'Changed in another tab' },
    });
    ready().editor.dispatch({ type: 'outsideChartChanged', project: outside, base });
    await expect.poll(() => ready().editor.state.history.present).toBe(outside);
    expect(ready().view.transcript).toEqual(stopped);
  });
});

function KeyPresence() {
  return <p>{useKeyPresent() ? 'Connected key' : 'No connected key'}</p>;
}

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
