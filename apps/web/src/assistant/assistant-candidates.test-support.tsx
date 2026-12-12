/** Shared fixtures for the assistant candidates browser tests: recorded turns, the provider stub, the editor harness and the expected candidate chart builders. */

import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import candidatesRecording from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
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
import { type AssistantSession, createAssistantSession } from './assistant-session';
import { KEYS_DATABASE } from './keys/vault-names';

export const TEST_KEY = 'sk-test-fake-candidates-0000';

export const REQUEST = 'Show how revenue compares across companies';

export const [TURN_1, TURN_2, TURN_3] = candidatesRecording.exchanges;

export interface ChatBody {
  messages: { role: string; content: unknown }[];
  tools: { function: { name: string } }[];
}

/** One chat request's answer: a recorded exchange, a stream held until abort, or one sent once a gate opens. */
export type ChatStep =
  | RecordedExchange
  | 'hold'
  | { after: Promise<void>; exchange: RecordedExchange };

export function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

export function replay(exchange: RecordedExchange, signal: AbortSignal): Response {
  const frames = exchange.events.map(({ frame }) => frame);
  const response = sseResponse(frames, exchange.status, signal);
  if (frames[0]?.trimStart().startsWith('{'))
    return new Response(response.body, {
      status: response.status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  return response;
}

/** A stream that never sends anything and errors when the request is aborted. */
export function heldStream(signal: AbortSignal): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener('abort', () => controller.error(abortError(signal)), { once: true });
    },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
}

/**
 * Fakes the provider: model listing, then one step per chat request, holding any request past the
 * last step. Returns the chat request bodies it received and whether a stream is being held.
 */
export function stubProvider(steps: readonly ChatStep[]) {
  const originalFetch = globalThis.fetch;
  const chatBodies: ChatBody[] = [];
  let held = false;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin === location.origin) return originalFetch(input, init);
    if (request.url.endsWith('/models'))
      return replay(modelsRecording.exchanges[0], request.signal);
    chatBodies.push(JSON.parse(await request.text()));
    const step = steps[chatBodies.length - 1] ?? 'hold';
    if (step === 'hold') {
      held = true;
      return heldStream(request.signal);
    }
    if ('after' in step) {
      held = true;
      // Return headers now, but hold the body so abort settlement can arrive late.
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          await step.after;
          try {
            const response = replay(step.exchange, request.signal);
            controller.enqueue(new Uint8Array(await response.arrayBuffer()));
            controller.close();
          } catch (error) {
            controller.error(error);
          }
        },
      });
      return new Response(body, {
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
      });
    }
    return replay(step, request.signal);
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return { chatBodies, held: () => held };
}

export function editorHarness(project: StudioProject) {
  let state: EditorState = {
    ...initialEditorState(),
    history: { past: [], present: project, future: [] },
  };
  const deps = commandDeps({
    getState: () => state,
    dispatch(action: EditorAction) {
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  return { deps, commands: createCommands(deps), state: () => state, dispatch: deps.dispatch };
}

export async function connectedSession(
  harness: ReturnType<typeof editorHarness>,
): Promise<AssistantSession> {
  await deleteDB(KEYS_DATABASE);
  const session = createAssistantSession({
    commands: harness.deps,
    record: null,
    saveRecord(record) {
      harness.dispatch({ type: 'assistantRecordChanged', record });
    },
    hostname: 'localhost',
  });
  onTestFinished(async () => {
    session.dispose();
    await session.forget();
    await deleteDB(KEYS_DATABASE);
  });
  await session.connect({
    provider: 'custom',
    key: TEST_KEY,
    baseUrl: 'http://assistant.test/v1',
    model: 'gpt-6.1-sol',
    remember: false,
  });
  return session;
}

export const FIRST_CALLS: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: 'Revenue by company' } },
  {
    name: 'chartType.choose',
    input: {
      type: 'stacked-area',
      assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] },
    },
  },
];

export const SECOND_CALLS: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: 'Revenue trend' } },
  { name: 'text.set', input: { key: 'subtitle', text: 'Each company over time' } },
];

export const THIRD_CALLS: OperationCall[] = [
  { name: 'data.renameColumn', input: { column: 'company', name: 'Firm' } },
  { name: 'text.set', input: { key: 'title', text: 'Revenue by firm' } },
];

export const CANDIDATES = [
  { title: 'Revenue by company', caption: 'Compares each company', calls: FIRST_CALLS },
  { title: 'Revenue trend', caption: 'Shows the change over time', calls: SECOND_CALLS },
  { title: 'Revenue by firm', caption: 'Names each firm', calls: THIRD_CALLS },
];

export function applied(from: StudioProject, calls: readonly OperationCall[]): StudioProject {
  const result = applyOperations(from, calls, { now: Date.now, newId: () => 'id' });
  if (!result.ok) throw new Error(`Expected the calls to apply: ${result.message}`);
  return result.project;
}

/** The recording's candidates at `indexes`, each project made by applying its calls to `from`. */
export function expectedItems(from: StudioProject, indexes = [0, 1, 2]) {
  return indexes.map((index) => ({
    ...CANDIDATES[index],
    project: applied(from, CANDIDATES[index].calls),
  }));
}

export async function suggested(session: AssistantSession): Promise<void> {
  session.suggestCharts(REQUEST);
  expect(session.view().running).toBe(true);
  await expect.poll(() => session.view().running).toBe(false);
}
