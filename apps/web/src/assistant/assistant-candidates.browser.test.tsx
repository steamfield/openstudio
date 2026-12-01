/** Candidates mode of the assistant session against the real editor reducer, operations and OpenAI chat adapter. */

import { CANDIDATES_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import candidatesRecording from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { deleteDB } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createCommands } from '../editor/commands/commands';
import {
  type EditorAction,
  type EditorState,
  editorReducer,
  initialEditorState,
} from '../editor/state/state';
import { commandDeps } from '../test/command-deps';
import { buildTurnMessage } from './assistant-preview';
import { type AssistantSession, createAssistantSession } from './assistant-session';
import { KEYS_DATABASE } from './keys/vault-names';

const TEST_KEY = 'sk-test-fake-candidates-0000';
const REQUEST = 'Show how revenue compares across companies';
const VIEWER_REFUSAL = 'This chart is open in another tab. Take over to edit here.';

interface ChatBody {
  messages: { role: string; content: unknown }[];
  tools: { function: { name: string } }[];
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

function replay(exchange: RecordedExchange, signal: AbortSignal): Response {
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
function heldStream(signal: AbortSignal): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener('abort', () => controller.error(abortError(signal)), { once: true });
    },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
}

/**
 * Fakes the provider: model listing, then the candidates recording's chat turns in order, holding
 * the stream from turn `holdFrom` on. Returns the chat request bodies it received.
 */
function stubProvider(holdFrom = Number.POSITIVE_INFINITY) {
  const originalFetch = globalThis.fetch;
  const chatBodies: ChatBody[] = [];
  let held = false;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin === location.origin) return originalFetch(input, init);
    if (request.url.endsWith('/models'))
      return replay(modelsRecording.exchanges[0], request.signal);
    chatBodies.push(JSON.parse(await request.text()));
    if (chatBodies.length >= holdFrom) {
      held = true;
      return heldStream(request.signal);
    }
    return replay(candidatesRecording.exchanges[chatBodies.length - 1], request.signal);
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return { chatBodies, held: () => held };
}

function editorHarness(project: StudioProject) {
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

async function connectedSession(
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
    baseUrl: 'http://localhost:11434/v1',
    model: 'gpt-6.1-sol',
    remember: false,
  });
  return session;
}

const FIRST_CALLS: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: 'Revenue by company' } },
  {
    name: 'chartType.choose',
    input: {
      type: 'stacked-area',
      assignment: { labels: ['year'], values: ['revenue'], groupBy: ['company'] },
    },
  },
];
const SECOND_CALLS: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: 'Revenue trend' } },
  { name: 'text.set', input: { key: 'subtitle', text: 'Each company over time' } },
];
const THIRD_CALLS: OperationCall[] = [
  { name: 'data.renameColumn', input: { column: 'company', name: 'Firm' } },
  { name: 'text.set', input: { key: 'title', text: 'Revenue by firm' } },
];

/** The candidates the recording builds, each project made by applying its calls to `from`. */
function expectedItems(from: StudioProject, count = 3) {
  return [
    { title: 'Revenue by company', caption: 'Compares each company', calls: FIRST_CALLS },
    { title: 'Revenue trend', caption: 'Shows the change over time', calls: SECOND_CALLS },
    { title: 'Revenue by firm', caption: 'Names each firm', calls: THIRD_CALLS },
  ]
    .slice(0, count)
    .map((item) => {
      const applied = applyOperations(from, item.calls, { now: Date.now, newId: () => 'id' });
      if (!applied.ok) throw new Error(`Expected ${item.title} to apply: ${applied.message}`);
      return { ...item, project: applied.project };
    });
}

async function suggested(session: AssistantSession): Promise<void> {
  session.suggestCharts(REQUEST);
  expect(session.view().running).toBe(true);
  await expect.poll(() => session.view().running).toBe(false);
}

describe('assistant candidates', () => {
  it('builds three candidates on copies of the request-time chart without touching history', async () => {
    const provider = stubProvider();
    const initial = newProject(structuredClone(revenueSpec));
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);
    const historyBefore = harness.state().history;

    session.suggestCharts('   ');
    expect(session.view().candidates).toBeUndefined();
    await suggested(session);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial),
      running: false,
    });
    expect(harness.state().history).toBe(historyBefore);
    expect(harness.state().history.past).toHaveLength(0);
    expect(harness.state().history.present).toBe(initial);
    expect(session.view().transcript.entries).toEqual([]);
    expect(session.view().costUsd).toBe(0.0035);

    expect(provider.chatBodies).toHaveLength(3);
    const [first] = provider.chatBodies;
    expect(first.messages.slice(0, 2)).toEqual([
      { role: 'system', content: `${SYSTEM_PROMPT}\n\n${CANDIDATES_PROMPT}` },
      { role: 'user', content: buildTurnMessage(initial, false, REQUEST).text },
    ]);
    const toolNames = first.tools.map((tool) => tool.function.name);
    expect(toolNames).toContain('start_candidate');
    expect(toolNames).not.toContain('suggest_text');
  });

  it('applies a picked candidate as one undo step that Undo reverses', async () => {
    stubProvider();
    const initial = newProject(structuredClone(revenueSpec));
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);
    await suggested(session);

    expect(session.pickCandidate(1)).toBe(true);

    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Revenue trend',
    ]);
    expect(harness.state().history.present).toEqual(expectedItems(initial)[1].project);
    expect(session.view().candidates?.error).toBeUndefined();
    harness.dispatch({ type: 'undone' });
    expect(harness.state().history.present).toBe(initial);
  });

  it('shows the refusal and changes nothing when the present chart refuses a candidate', async () => {
    stubProvider();
    const harness = editorHarness(newProject(structuredClone(revenueSpec)));
    const session = await connectedSession(harness);
    await suggested(session);
    expect(
      harness.commands.apply({
        name: 'data.renameColumn',
        input: { column: 'company', name: 'Business' },
      }),
    ).toBe(true);
    const historyBefore = harness.state().history;

    expect(session.pickCandidate(2)).toBe(false);

    expect(harness.state().history).toBe(historyBefore);
    expect(session.view().candidates?.error).toBe('“company” is not an editable source column.');
    expect(session.view().candidates?.items).toHaveLength(3);
  });

  it('neither suggests nor picks in a viewer tab', async () => {
    const provider = stubProvider();
    const harness = editorHarness(newProject(structuredClone(revenueSpec)));
    const session = await connectedSession(harness);
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();

    session.suggestCharts(REQUEST);
    expect(session.view().running).toBe(false);
    expect(session.view().candidates).toBeUndefined();
    expect(provider.chatBodies).toEqual([]);

    harness.dispatch({ type: 'chartLockGained' });
    await suggested(session);
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();
    const historyBefore = harness.state().history;

    expect(session.pickCandidate(0)).toBe(false);
    expect(harness.state().history).toBe(historyBefore);
    expect(session.view().candidates?.error).toBe(VIEWER_REFUSAL);
  });

  it('keeps the candidates finished before Stop', async () => {
    const provider = stubProvider(2);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    session.stop();
    await expect.poll(() => session.view().running).toBe(false);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, 2),
      running: false,
    });
    expect(harness.state().history.present).toBe(initial);
    expect(session.pickCandidate(0)).toBe(true);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Revenue by company',
    ]);
  });
});
