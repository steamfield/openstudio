/** Candidates mode of the assistant session against the real editor reducer, operations and OpenAI chat adapter. */

import { CANDIDATES_PROMPT, SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import lengthRecording from '@openstudio/assistant/test/recordings/openai/length.json';
import candidatesRecording from '@openstudio/assistant/test/recordings/openai/session-candidates.json';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { type RecordedExchange, sseResponse } from '@openstudio/assistant/test/sse';
import { assistantTools } from '@openstudio/core/assistant/tools';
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
const [TURN_1, TURN_2, TURN_3] = candidatesRecording.exchanges;

interface ChatBody {
  messages: { role: string; content: unknown }[];
  tools: { function: { name: string } }[];
}

/** One chat request's answer: a recorded exchange, a stream held until abort, or one sent once a gate opens. */
type ChatStep = RecordedExchange | 'hold' | { after: Promise<void>; exchange: RecordedExchange };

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

/** A documented-format OpenAI chat turn that calls `calls` in order, like the recordings. */
function toolTurn(calls: [id: string, name: string, args: unknown][]): RecordedExchange {
  const chunk = (choice: unknown) => ({
    frame: `data: ${JSON.stringify({
      id: 'chatcmpl-inline',
      object: 'chat.completion.chunk',
      created: 1796140900,
      model: 'gpt-6.1-sol',
      choices: [choice],
    })}\n\n`,
  });
  return {
    url: 'https://api.openai.com/v1/chat/completions',
    status: 200,
    request: { model: 'gpt-6.1-sol', stream: true },
    headers: { 'content-type': 'application/json' },
    events: [
      ...calls.map(([id, name, args], index) =>
        chunk({
          index: 0,
          delta: {
            ...(index === 0 ? { role: 'assistant', content: null } : {}),
            tool_calls: [
              { index, id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
            ],
          },
          finish_reason: null,
        }),
      ),
      chunk({ index: 0, delta: {}, finish_reason: 'tool_calls' }),
      { frame: 'data: [DONE]\n\n' },
    ],
  };
}

/**
 * Fakes the provider: model listing, then one step per chat request, holding any request past the
 * last step. Returns the chat request bodies it received and whether a stream is being held.
 */
function stubProvider(steps: readonly ChatStep[]) {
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
      await step.after;
      return replay(step.exchange, request.signal);
    }
    return replay(step, request.signal);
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

const CANDIDATES = [
  { title: 'Revenue by company', caption: 'Compares each company', calls: FIRST_CALLS },
  { title: 'Revenue trend', caption: 'Shows the change over time', calls: SECOND_CALLS },
  { title: 'Revenue by firm', caption: 'Names each firm', calls: THIRD_CALLS },
];

function applied(from: StudioProject, calls: readonly OperationCall[]): StudioProject {
  const result = applyOperations(from, calls, { now: Date.now, newId: () => 'id' });
  if (!result.ok) throw new Error(`Expected the calls to apply: ${result.message}`);
  return result.project;
}

/** The recording's candidates at `indexes`, each project made by applying its calls to `from`. */
function expectedItems(from: StudioProject, indexes = [0, 1, 2]) {
  return indexes.map((index) => ({
    ...CANDIDATES[index],
    project: applied(from, CANDIDATES[index].calls),
  }));
}

async function suggested(session: AssistantSession): Promise<void> {
  session.suggestCharts(REQUEST);
  expect(session.view().running).toBe(true);
  await expect.poll(() => session.view().running).toBe(false);
}

describe('assistant candidates', () => {
  it('builds three candidates on copies of the request-time chart without touching history or the conversation', async () => {
    const provider = stubProvider([TURN_1, TURN_2, TURN_3, ...setTitleRecording.exchanges]);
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
    expect(session.view().transcript.entries).toEqual([]);
    expect(session.view().costUsd).toBe(0.0035);
    expect(provider.chatBodies).toHaveLength(3);
    const [first] = provider.chatBodies;
    expect(first.messages).toEqual([
      { role: 'system', content: `${SYSTEM_PROMPT}\n\n${CANDIDATES_PROMPT}` },
      { role: 'user', content: buildTurnMessage(initial, false, REQUEST).text },
    ]);
    expect(first.tools.map((tool) => tool.function.name).sort()).toEqual(
      [...assistantTools().map((tool) => tool.name), 'compute_rows', 'start_candidate'].sort(),
    );

    session.send('Update the title');
    await expect.poll(() => session.view().running).toBe(false);
    expect(provider.chatBodies[3].messages).toEqual([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildTurnMessage(initial, false, 'Update the title').text },
    ]);
  });

  it('applies a picked candidate as one undo step, then has nothing left to pick', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);
    await suggested(session);

    expect(session.pickCandidate(1)).toBe(true);
    const afterPick = harness.state().history;
    expect(afterPick.past.map((entry) => entry.label)).toEqual(['Assistant: Revenue trend']);
    expect(afterPick.present).toEqual(expectedItems(initial)[1].project);
    expect(session.view().candidates).toBeUndefined();

    expect(session.pickCandidate(1)).toBe(false);
    expect(harness.state().history).toBe(afterPick);
    harness.dispatch({ type: 'undone' });
    expect(harness.state().history.present).toBe(initial);
  });

  it('shows the refusal and changes nothing when the present chart refuses a candidate', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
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

  it('applies a stale but compatible pick on top of the edited chart, after a manual edit that did not interrupt the suggestion', async () => {
    const gate = Promise.withResolvers<void>();
    const provider = stubProvider([TURN_1, { after: gate.promise, exchange: TURN_2 }, TURN_3]);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    expect(
      harness.commands.apply({
        name: 'text.set',
        input: { key: 'footer', text: 'Source: filings' },
      }),
    ).toBe(true);
    session.editorChanged();
    const edited = harness.state().history.present;
    gate.resolve();
    await expect.poll(() => session.view().running).toBe(false);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial),
      running: false,
    });
    expect(session.pickCandidate(1)).toBe(true);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Set the notes to “Source: filings”',
      'Assistant: Revenue trend',
    ]);
    expect(harness.state().history.present).toEqual(applied(edited, SECOND_CALLS));
  });

  it('neither suggests nor picks in a viewer tab', async () => {
    const provider = stubProvider([TURN_1, TURN_2, TURN_3]);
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

  it('stops a suggestion when the chart lock is lost and refuses to pick what it kept', async () => {
    const provider = stubProvider([TURN_1]);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    harness.dispatch({ type: 'chartLockLost' });
    session.editorChanged();
    await expect.poll(() => session.view().running).toBe(false);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, [0]),
      running: false,
    });
    expect(session.pickCandidate(0)).toBe(false);
    expect(harness.state().history.present).toBe(initial);
    expect(session.view().candidates?.error).toBe(VIEWER_REFUSAL);
  });

  it('keeps only the candidates finished before Stop and refuses a pick while running', async () => {
    const provider = stubProvider([TURN_1]);
    const initial = newProject(structuredClone(revenueSpec));
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    expect(session.view().candidates?.items).toEqual(expectedItems(initial, [0]));
    expect(session.pickCandidate(0)).toBe(false);
    expect(harness.state().history.present).toBe(initial);
    session.stop();
    await expect.poll(() => session.view().running).toBe(false);

    // The second candidate had its calls applied but was still open, so it may be half built.
    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, [0]),
      running: false,
    });
    expect(session.pickCandidate(0)).toBe(true);
    expect(harness.state().history.past.map((entry) => entry.label)).toEqual([
      'Assistant: Revenue by company',
    ]);
  });

  it('drops a candidate that Stop interrupts before any of its calls ran', async () => {
    const provider = stubProvider([
      toolTurn([
        [
          'c1',
          'start_candidate',
          { title: 'Revenue trend', caption: 'Shows the change over time' },
        ],
        ['o1', 'text_set', { key: 'title', text: 'Revenue trend' }],
        ['o2', 'text_set', { key: 'subtitle', text: 'Each company over time' }],
        ['c2', 'start_candidate', { title: 'Revenue by firm', caption: 'Names each firm' }],
      ]),
    ]);
    const initial = newProject(structuredClone(revenueSpec));
    const session = await connectedSession(editorHarness(initial));

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    session.stop();
    await expect.poll(() => session.view().running).toBe(false);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, [1]),
      running: false,
    });
  });

  it('never keeps a candidate that no call changed', async () => {
    stubProvider([
      toolTurn([
        ['c1', 'start_candidate', { title: 'Empty', caption: 'Nothing here' }],
        [
          'c2',
          'start_candidate',
          { title: 'Revenue trend', caption: 'Shows the change over time' },
        ],
        ['o1', 'text_set', { key: 'title', text: 'Revenue trend' }],
        ['o2', 'text_set', { key: 'subtitle', text: 'Each company over time' }],
      ]),
      TURN_3,
    ]);
    const initial = newProject(structuredClone(revenueSpec));
    const session = await connectedSession(editorHarness(initial));
    await suggested(session);
    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, [1]),
      running: false,
    });
  });

  it('forgets the candidates when the chart record is replaced', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
    const session = await connectedSession(editorHarness(newProject(structuredClone(revenueSpec))));
    await suggested(session);
    expect(session.view().candidates?.items).toHaveLength(3);
    session.replaceRecord(null);
    expect(session.view().candidates).toBeUndefined();
  });

  const LIMIT_COPY =
    'The assistant reached its limit before finishing. Only the charts it finished are shown.';
  const FAILED_COPY =
    'The assistant could not build the charts. Try again, or describe the chart another way.';
  const opening: [string, string, unknown] = [
    'c1',
    'start_candidate',
    { title: 'Revenue', caption: 'Compares' },
  ];
  it.each([
    ['the length limit', [toolTurn([opening]), lengthRecording.exchanges[0]], LIMIT_COPY],
    [
      'a start_candidate refused three times',
      [
        toolTurn([
          ['c1', 'start_candidate', { title: '', caption: 'Compares' }],
          ['c2', 'start_candidate', { title: 'Revenue', caption: '' }],
          ['c3', 'start_candidate', { title: '', caption: '' }],
        ]),
      ],
      FAILED_COPY,
    ],
    [
      'operations called three times before any candidate',
      [
        toolTurn([
          ['o1', 'text_set', { key: 'title', text: 'Early' }],
          ['o2', 'text_set', { key: 'title', text: 'Early again' }],
          ['o3', 'text_set', { key: 'title', text: 'Early once more' }],
        ]),
      ],
      FAILED_COPY,
    ],
    [
      'an operation refused three times',
      [
        toolTurn([
          opening,
          ['o1', 'data_renameColumn', { column: 'nope', name: 'Other' }],
          ['o2', 'data_renameColumn', { column: 'nope', name: 'Other' }],
          ['o3', 'data_renameColumn', { column: 'nope', name: 'Other' }],
        ]),
      ],
      '“nope” is not an editable source column.',
    ],
  ] as const)('ends a suggestion on %s with its own copy and no candidates', async (_name, steps, error) => {
    stubProvider(steps);
    const session = await connectedSession(editorHarness(newProject(structuredClone(revenueSpec))));
    await suggested(session);
    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: [],
      running: false,
      error,
    });
  });
});
