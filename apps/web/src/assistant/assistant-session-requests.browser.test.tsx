/** Exercises the request an assistant session sends and what it refuses to send: the preview, empty text, suggested titles, viewer tabs, a lost chart lock and editor resets. */

import { SYSTEM_PROMPT } from '@openstudio/assistant/loop';
import anthropicModels from '@openstudio/assistant/test/recordings/anthropic/acceptance-models.json';
import anthropicText from '@openstudio/assistant/test/recordings/anthropic/text.json';
import geminiModels from '@openstudio/assistant/test/recordings/gemini/acceptance-models.json';
import geminiText from '@openstudio/assistant/test/recordings/gemini/text.json';
import key401Recording from '@openstudio/assistant/test/recordings/openai/acceptance-key-401.json';
import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import suggestTitleRecording from '@openstudio/assistant/test/recordings/openai/session-suggest-title.json';
import twiceFailedRecording from '@openstudio/assistant/test/recordings/openai/session-twice-failed.json';
import twoParallelCallsRecording from '@openstudio/assistant/test/recordings/openai/two-parallel-calls.json';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { deleteDB } from 'idb';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { editorReducer, initialEditorState } from '../editor/state/state';
import { openStore } from '../store/open-store';
import { assistantChart } from '../test/assistant-projects';
import { FIND_REQUEST, findDataKeys, OD_KEY, QUESTION } from '../test/find-data';
import { accountsServer } from '../test/local-server';
import { enableAssistant, textFrames } from '../test/organization-assistant';
import { UNEXPECTED_STOP_COPY } from './assistant-copy';
import { type AssistantSession, createAssistantSession } from './assistant-session';
import {
  ANNOTATION_TEXT_REFUSAL,
  CUSTOM_BASE_URL,
  connectedSession,
  createHeldStreamResponse,
  expectTranscript,
  liveEditorDeps,
  registerSessionCleanup,
  replayExchange,
  sentBody,
  stubProviderFetch,
  TEST_KEY,
  TEST_MODEL,
  userText,
} from './assistant-session.test-support';
import { NEXT_STEP_SUGGEST_REQUEST } from './chart-request';
import { KEYS_DATABASE } from './keys/vault-names';
import { createOrganizationTransport } from './organization';
import { CHAT, traffic } from './organization.test-support';
import { type RequestOperation, requestDisclosure } from './request-disclosure';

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

describe('createAssistantSession', () => {
  it('builds preview matching the exact request body sent to fetch without the key', async () => {
    await deleteDB(KEYS_DATABASE);
    const harness = liveEditorDeps(assistantChart());
    const { requests } = stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return Response.json({
          data: [{ id: TEST_MODEL, top_provider: { max_completion_tokens: 12345 } }],
        });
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
      'Selection',
    ]);
    expect(preview.body).not.toContain(TEST_KEY);

    session.send(prompt, context);
    await expect.poll(() => session.view().running).toBe(false);

    const sent = requests.find((request) => request.url.endsWith('/chat/completions'));
    expect(sent).toBeDefined();
    expect(sentBody(preview)).toMatchObject({ max_tokens: 12345 });
    expect(sentBody(preview)).toEqual(sent?.body);
    expect(sent?.headers.authorization).toBe(`Bearer ${TEST_KEY}`);
  });

  it('ignores a request of only whitespace without sending anything', async () => {
    const harness = liveEditorDeps(assistantChart());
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
    const harness = liveEditorDeps(assistantChart());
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

  it('aborts a held reply when the chart lock is lost', async () => {
    const harness = liveEditorDeps(assistantChart());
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
      {
        role: 'assistant',
        text: '',
        changes: [],
        status: 'stopped',
        error: 'Stopped because another tab took over the chart.',
      },
    ]);
  });

  it('resets on chartOpened and keeps the conversation on import and outside edits', () => {
    const first = assistantChart();
    const outside = assistantChart({ title: 'Updated outside' });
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
      requestMode: { replyId: 'a2', kind: 'edit' },
      transcript: {
        entries: [
          { role: 'you', id: 'u2', text: 'Changed' },
          {
            role: 'assistant',
            id: 'a2',
            text: 'Using the previous rows',
            changes: [],
            status: 'running',
          },
        ],
      },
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

    expect(editorReducer(changed, { type: 'imported' }).assistant).toEqual({
      sendRows: false,
      transcript: {
        entries: [
          { role: 'you', id: 'u2', text: 'Changed' },
          {
            role: 'assistant',
            id: 'a2',
            text: 'Using the previous rows',
            changes: [],
            status: 'stopped',
          },
          { role: 'divider', id: expect.any(String), text: 'Data changed: 4 rows to 4 rows.' },
        ],
      },
    });
    expect(
      editorReducer(changed, { type: 'chartOpened', project: first, revision: 2 }).assistant,
    ).toBeNull();
  });
});

describe('reply failures and requests across provider connections', () => {
  it('keeps the failed copy when an operation repeats its refusal before any change', async () => {
    const harness = liveEditorDeps(assistantChart());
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
    const harness = liveEditorDeps(assistantChart());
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
    const harness = liveEditorDeps(assistantChart());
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
    const harness = liveEditorDeps(assistantChart());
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
        {
          label: 'Columns',
          text: 'year, date, 2023-01-01 to 2024-01-01; revenue, number, 383 to 638; company, text, 2 category values',
        },
        { label: 'Rows', text: 'Current chart rows: off.' },
        {
          label: 'Tools',
          text: 'Available edits and calculations. Results may follow during the reply.',
        },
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

it('describes the withheld chart when a filter breaks', () => {
  const harness = liveEditorDeps(brokenFilterChart());
  const session = createAssistantSession({
    commands: harness.deps,
    record: null,
    saveRecord: harness.saveRecord,
    hostname: 'localhost',
  });
  registerSessionCleanup(session);
  expect(session.preview('Explain this chart').parts).toEqual([
    { label: 'Your words', text: 'The request you are writing' },
    {
      label: 'The chart',
      text: 'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
    },
    { label: 'Columns', text: 'None' },
    { label: 'Rows', text: 'Not sent.' },
    {
      label: 'Tools',
      text: 'Available edits and calculations. Results may follow during the reply.',
    },
  ]);
});

/** Follow a source from discovery to a saved revision, then finish and suggest with the same adapter. */
async function previewJourney(
  harness: ReturnType<typeof liveEditorDeps>,
  session: AssistantSession,
  posted: () => unknown[],
) {
  const previews: unknown[] = [];
  async function press(operation: RequestOperation, text: string) {
    const view = session.view();
    const disclosure = requestDisclosure({
      operation,
      view,
      preview: session.preview(text, undefined, operation),
    });
    expect(disclosure.body).toBeDefined();
    expect(disclosure.body).not.toContain(TEST_KEY);
    expect(disclosure.body).not.toContain(OD_KEY);
    previews.push(sentBody(disclosure));
    if (operation === 'suggest') session.suggestCharts(text);
    else if (operation === 'edit') session.send(text);
    else session.sendFindData(text);
    await expect
      .poll(() => session.view().running || !!session.view().findData?.running)
      .toBe(false);
    expect(posted()).toEqual(previews);
  }
  session.findData(FIND_REQUEST);
  await expect.poll(() => session.view().findData?.needs).toBe('send');
  await press('findData', QUESTION);

  const saved = queryOrigin(
    { sql: 'SELECT * FROM "hud/fair-market-rents" WHERE year >= ?', params: [2023] },
    0,
  );
  if (!saved.ok) throw Error(saved.reason);
  const project = { ...assistantChart(), dataOrigin: saved.origin };
  harness.dispatch({ type: 'chartOpened', project, revision: 1, assistant: null });
  session.replaceRecord(null);
  session.findData({ ...FIND_REQUEST, revision: true });
  await expect.poll(() => session.view().findData?.needs).toBe('send');
  await press('reviseData', 'Include 2022');
  session.hideReview();
  await press('edit', 'Retitle the chart');
  session.setSendRows(true);
  await press('suggest', 'Compare companies');
  await press('suggest', NEXT_STEP_SUGGEST_REQUEST);
}

it.each([
  { provider: 'custom', models: modelsRecording, text: twoParallelCallsRecording.exchanges[1] },
  { provider: 'openai', models: modelsRecording, text: twoParallelCallsRecording.exchanges[1] },
  { provider: 'anthropic', models: anthropicModels, text: anthropicText.exchanges[0] },
  { provider: 'gemini', models: geminiModels, text: geminiText.exchanges[0] },
] as const)(
  'matches the first POST of each operation with a personal $provider key',
  async ({ provider, models, text }) => {
    await findDataKeys({ model: false });
    const { requests } = stubProviderFetch((request, signal) =>
      replayExchange(request.method === 'GET' ? models.exchanges[0] : text, signal),
    );
    const harness = liveEditorDeps(pendingTableProject('Rent'));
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
      model: models.model,
      remember: false,
      ...(provider === 'custom' && { baseUrl: CUSTOM_BASE_URL }),
    });
    await previewJourney(harness, session, () =>
      requests.filter((r) => r.method === 'POST').map((r) => r.body),
    );
  },
);

it('matches each workspace operation to the browser envelope before proxy translation', async () => {
  const server = await accountsServer({ as: 'member', provider: true });
  await enableAssistant(server, { ownKeys: false });
  const opened = await openStore();
  if (!opened.token) throw Error('Expected a workspace token.');
  await findDataKeys({ model: false });
  const requests = traffic();
  const harness = liveEditorDeps(pendingTableProject('Rent'));
  const session = createAssistantSession({
    commands: harness.deps,
    record: null,
    saveRecord: harness.saveRecord,
    hostname: location.hostname,
    organization: {
      host: location.host,
      transport: createOrganizationTransport(opened.token, (input, init) =>
        globalThis.fetch(input, init),
      ),
    },
  });
  onTestFinished(() => session.dispose());
  for (let i = 0; i < 5; i++)
    await server.provider.queue(CHAT, { frames: textFrames('Done.', 1, 1) });
  await session.restore();
  await previewJourney(harness, session, () =>
    requests.filter((r) => r.path.endsWith('/assistant/turn')).map((r) => r.body),
  );
});
