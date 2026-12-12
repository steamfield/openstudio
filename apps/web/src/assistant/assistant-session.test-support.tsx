/** Shared fixtures for the assistant-session browser tests: stubbed provider fetch, held streams, a live editor and a session harness. */

import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import type { StudioProject } from '@openstudio/core/project';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { deleteDB } from 'idb';
import { expect, onTestFinished, vi } from 'vitest';
import { createCommands } from '../editor/commands/commands';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../editor/state/state';
import { commandDeps } from '../test/command-deps';
import { buildTurnMessage } from './assistant-preview';
import {
  type AssistantSession,
  createAssistantSession,
  type SentPreview,
} from './assistant-session';
import { KEYS_DATABASE } from './keys/vault-names';

export const CUSTOM_BASE_URL = 'http://assistant.test/v1';

export const TEST_KEY = 'sk-or-v1-test0000';

export const TEST_MODEL = 'gpt-6.1-sol';

export const SECOND_MODEL = 'untested-model';

export interface CapturedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

export type FetchResponder = (
  request: CapturedRequest,
  signal: AbortSignal,
) => Response | Promise<Response>;

export function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

export function replayExchange(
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

export function createHeldStreamResponse(signal: AbortSignal): {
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

export function stubProviderFetch(responder: FetchResponder) {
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

export function liveEditorDeps(project: StudioProject) {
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
export function userText(project: StudioProject, request: string): string {
  return buildTurnMessage(project, false, request).text;
}

export function registerSessionCleanup(session: AssistantSession): void {
  onTestFinished(async () => {
    session.dispose();
    await session.forget();
    await deleteDB(KEYS_DATABASE);
  });
}

export const STOPPED_COPY = 'Stopped. Changes so far are one undo step.';

export const ANNOTATION_TEXT_REFUSAL = 'Enter text for the annotation.';

/** The preview's request body as sent, failing the test when the preview has none. */
export function sentBody(preview: SentPreview): { model: string; messages: unknown[] } {
  if (preview.body === undefined) throw new Error('Expected the preview to carry a body.');
  return JSON.parse(preview.body);
}

export type EntryWithoutId =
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

export function expectTranscript(session: AssistantSession, entries: EntryWithoutId[]): void {
  expect(session.view().transcript.entries).toEqual(
    entries.map((entry, index) => ({
      ...entry,
      id: session.view().transcript.entries[index]?.id,
    })),
  );
}

export async function connectedSession(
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
