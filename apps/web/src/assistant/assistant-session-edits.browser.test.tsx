/** Exercises how an assistant reply's tool calls become one undo entry, and how stops, manual edits and repeated refusals leave history. */

import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import addMoveTypeRecording from '@openstudio/assistant/test/recordings/openai/session-add-move-type.json';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import twiceFailedRecording from '@openstudio/assistant/test/recordings/openai/session-twice-failed.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { deleteDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { type AssistantSession, createAssistantSession } from './assistant-session';
import {
  ANNOTATION_TEXT_REFUSAL,
  type CapturedRequest,
  CUSTOM_BASE_URL,
  connectedSession,
  createHeldStreamResponse,
  expectTranscript,
  liveEditorDeps,
  registerSessionCleanup,
  replayExchange,
  STOPPED_COPY,
  stubProviderFetch,
  TEST_KEY,
  TEST_MODEL,
  userText,
} from './assistant-session.test-support';
import { KEYS_DATABASE } from './keys/vault-names';

function firstNoteId(project: StudioProject): string {
  const id = chartOf(project.spec)?.annotations?.[0]?.id;
  if (!id) throw new Error('Expected an annotation with an id.');
  return id;
}

describe('createAssistantSession', () => {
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
});
