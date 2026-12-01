/** Exercises assistant-copy, assistant-session and useAssistant against real editor state, storage and provider adapters. */

import { ProviderError } from '@openstudio/assistant/model-client';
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
import { newProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { recordFor } from '@openstudio/library/chart-record';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { deleteDB } from 'idb';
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
import { createMemoryThemeStore, THEMES_DB } from '../store/open-theme-store';
import { holdAutosave } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { commandDeps } from '../test/command-deps';
import { connectCopy, endingCopy, UNEXPECTED_REPLY_COPY } from './assistant-copy';
import {
  type AssistantSession,
  type AssistantView,
  createAssistantSession,
} from './assistant-session';
import { keyLines } from './keys/vault';
import { KEYS_DATABASE } from './keys/vault-names';
import { useAssistant } from './useAssistant';

const CUSTOM_BASE_URL = 'http://localhost:11434/v1';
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

describe('assistant-copy', () => {
  it('maps reply endings and provider errors to exact RFC copy with provider labels', () => {
    expect(endingCopy({ kind: 'done' }, 'openrouter')).toBeUndefined();
    expect(endingCopy({ kind: 'stopped' }, 'openai')).toBe(
      'Stopped. The changes made before that are kept as one step you can undo.',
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
      'localhost:11434 did not answer this page. It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.',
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
    expect(replyEntry).toEqual({
      role: 'assistant',
      id: replyEntry.id,
      text: 'Added and moved the note, then switched to stacked area.',
      status: 'done',
      changes: [
        { operation: 'annotation.add', label: 'Add the note “Peak”' },
        { operation: 'annotation.update', label: 'Move the note “Peak”' },
        { operation: 'chartType.choose', label: 'Change chart type to Stacked area' },
      ],
    });
    expect(view.costUsd).toBe(0.0042);
    expect(view.undoReplyId).toBe(replyEntry.id);
    expect(harness.state().history.group).toBeUndefined();
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Add the note “Peak”',
    ]);
    expect(harness.actions.some((action) => action.type === 'editGroupClosed')).toBe(true);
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

    await expect.poll(() => session.view().running).toBe(false);
    const reply = session.view().transcript.entries[1];
    expect(reply).toMatchObject({
      role: 'assistant',
      status: 'stopped',
      error: 'Stopped. The changes made before that are kept as one step you can undo.',
      changes: [{ operation: 'annotation.add', label: 'Add the note “Peak”' }],
    });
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

    await expect.poll(() => session.view().running).toBe(false);
    const reply = session.view().transcript.entries[1];
    expect(reply).toMatchObject({
      role: 'assistant',
      status: 'stopped',
      error: 'Stopped. The changes made before that are kept as one step you can undo.',
      changes: [{ operation: 'annotation.add', label: 'Add the note “Peak”' }],
    });
    expect(session.view().undoReplyId).toBe(reply.id);
    expect(session.undo(reply.id)).toBe(true);
    expect(harness.state().history.present).toEqual(initial);
  });

  it('undoes earlier changes when an operation fails twice', async () => {
    await deleteDB(KEYS_DATABASE);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = liveEditorDeps(initial);
    let chatTurn = 0;

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      const exchange = twiceFailedRecording.exchanges[chatTurn];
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
    expect(harness.state().history.present).toEqual(initial);
    expect(harness.state().history.past).toEqual([]);
    expect(harness.state().history.future.map((entry) => entry.label)).toEqual([
      'Assistant: Set the title to “Temporary change”',
    ]);
    expect(session.view().undoReplyId).toBeUndefined();
    expect(session.view().transcript.entries[1]).toMatchObject({
      role: 'assistant',
      status: 'failed',
      error: 'Enter text for the annotation.',
    });
  });

  it('undoes the reply, shows the fixed sentence, and logs once without key, body or rows on unexpected failure', async () => {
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
    expect(harness.state().history.present).toEqual(initial);
    expect(session.view().undoReplyId).toBeUndefined();
    expect(session.view().transcript.entries[1]).toMatchObject({
      role: 'assistant',
      status: 'failed',
      error: UNEXPECTED_REPLY_COPY,
    });
    expect(errors).toHaveBeenCalledTimes(1);
    const [message, meta, cause] = errors.mock.calls[0];
    expect(message).toBe('Assistant reply failed unexpectedly.');
    expect(meta).toEqual({ provider: 'custom', model: TEST_MODEL });
    expect(cause).toBeInstanceOf(Error);
    const serializedLog = JSON.stringify(errors.mock.calls);
    expect(serializedLog).not.toContain(TEST_KEY);
    expect(serializedLog).not.toContain('Amazon');
    expect(serializedLog).not.toContain('Rename the title');
  });

  it('shows exact RFC copy for 402, 429 and 500 endings', async () => {
    await deleteDB(KEYS_DATABASE);
    const recordedErrors = [
      {
        exchange: error402Recording.exchanges[0],
        expected:
          'Custom endpoint declined the request: out of credit. Add credit or choose another model.',
      },
      {
        exchange: error429Recording.exchanges[0],
        expected:
          'Custom endpoint declined the request: rate limited. Try again in a minute, or choose another model.',
      },
      {
        exchange: error500Recording.exchanges[0],
        expected:
          'Custom endpoint is not answering right now. Try again in a minute, or choose another model.',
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

    for (const [index, entry] of recordedErrors.entries()) {
      session.send(`Request ${index + 1}`);
      await expect.poll(() => session.view().running).toBe(false);
      const reply = session.view().transcript.entries.at(-1);
      expect(reply).toMatchObject({
        role: 'assistant',
        status: 'providerError',
        error: entry.expected,
      });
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
    expect(session.view().transcript.entries.at(-1)).toMatchObject({
      role: 'divider',
      text: `Custom endpoint · ${SECOND_MODEL}`,
    });

    session.send('Second question');
    await expect.poll(() => session.view().running).toBe(false);

    const chatRequests = requests.filter((request) => request.url.endsWith('/chat/completions'));
    expect(chatRequests).toHaveLength(2);
    const secondBody = chatRequests[1].body as {
      model: string;
      messages: { role: string; content: string }[];
    };
    expect(secondBody.model).toBe(SECOND_MODEL);
    expect(secondBody.messages.map((message) => message.role)).toEqual(['system', 'user']);
    expect(secondBody.messages[1].content).toContain('Second question');
    expect(secondBody.messages[1].content).not.toContain('First question');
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
    expect(JSON.parse(preview.body)).toEqual(sent?.body);
    expect(sent?.headers.authorization).toBe(`Bearer ${TEST_KEY}`);
  });

  it('ignores empty requests, refuses sends in viewer mode, applies suggestions, and treats malformed stored records as none', async () => {
    await deleteDB(KEYS_DATABASE);
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
    onTestFinished(() => warnings.mockRestore());

    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    let chatTurn = 0;
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      const exchange = suggestTitleRecording.exchanges[chatTurn];
      chatTurn += 1;
      return replayExchange(exchange, signal);
    });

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

    await session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });

    const requestsBeforeEmpty = requests.length;
    session.send('   \n\t  ');
    expect(session.view().running).toBe(false);
    expect(session.view().transcript).toEqual({ entries: [] });
    expect(requests.length).toBe(requestsBeforeEmpty);

    session.send('Suggest a title');
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().suggestions).toMatchObject({
      field: 'title',
      options: ['Revenue by company', 'Big Tech revenue'],
    });
    session.applySuggestion('Revenue by company');
    expect(harness.state().history.present.spec.chrome?.title).toBe('Revenue by company');
    expect(session.view().suggestions).toBeUndefined();

    harness.dispatch({ type: 'chartLockLost' });
    expect(session.view().readOnly).toBe(true);
    const requestsBeforeViewer = requests.length;
    session.send('Should be ignored');
    expect(session.view().running).toBe(false);
    expect(requests.length).toBe(requestsBeforeViewer);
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

  it('aborts a held reply when the chart lock is lost or the chart changes', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(newProject(structuredClone(revenueSpec)));
    let currentChartId = 'chart-a';
    const depsWithChart = {
      ...harness.deps,
      chart: {
        store: createMemoryStore(),
        themes: createMemoryThemeStore(),
        location: { kind: 'browser' as const },
        get id() {
          return currentChartId;
        },
        route: DEFAULT_ROUTE,
        isOpen: true,
        currentHash: () => '',
        openHash() {},
        openLibrary() {},
        reload: async () => {},
        save: async () => true,
        flush: async () => true,
      },
    };
    let held: ReturnType<typeof createHeldStreamResponse> | null = null;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      held = createHeldStreamResponse(signal);
      return held.response;
    });

    const session = createAssistantSession({
      commands: depsWithChart,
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

    session.send('Long edit while lock drops');
    await expect.poll(() => held !== null).toBe(true);
    harness.dispatch({ type: 'chartLockLost' });
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().transcript.entries.at(-1)).toMatchObject({
      role: 'assistant',
      status: 'stopped',
      error: 'Stopped. The changes made before that are kept as one step you can undo.',
    });

    harness.dispatch({ type: 'chartLockGained' });
    held = null;
    session.send('Long edit while chart changes');
    await expect.poll(() => held !== null).toBe(true);
    currentChartId = 'chart-b';
    await expect.poll(() => session.view().running).toBe(false);
    expect(session.view().transcript.entries.at(-1)).toMatchObject({
      role: 'assistant',
      status: 'stopped',
      error: 'Stopped. The changes made before that are kept as one step you can undo.',
    });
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
    expect(session.view().transcript.entries.at(-1)).toMatchObject({
      role: 'divider',
      text: `OpenAI · ${TEST_MODEL}`,
    });

    session.send('Second provider question');
    await expect.poll(() => session.view().running).toBe(false);
    const chatRequests = requests.filter((request) => request.url.endsWith('/chat/completions'));
    expect(chatRequests).toHaveLength(2);
    const secondBody = chatRequests[1].body as { messages: { role: string; content: string }[] };
    expect(secondBody.messages.map((message) => message.role)).toEqual(['system', 'user']);
    expect(secondBody.messages[1].content).not.toContain('First provider question');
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
});
