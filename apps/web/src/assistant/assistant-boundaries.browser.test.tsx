/**
 * A reply in flight on a map whose boundaries attach meanwhile: the attach swaps the open project
 * for an attached copy of the same document, which is no edit, so the reply goes on.
 *
 * In the running editor this happens when Try again, or the reply's own call, loads a set that
 * failed earlier. Vitest browser mode cannot make a failed dynamic import succeed later, so the
 * test dispatches the attach the editor's load listener sends, over the real reducer and session.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { attachGeography } from '@openstudio/core/geography/attach';
import { needsGeography } from '@openstudio/core/geography/reference';
import { REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import type { OperationCall } from '@openstudio/core/operations/types';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
} from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { deleteDB } from 'idb';
import { expect, onTestFinished, test, vi } from 'vitest';
import { type EditorState, editorReducer, initialEditorState } from '../editor/state/state';
import { ASSISTANT_HOST, recordedCalls } from '../test/assistant';
import { commandDeps } from '../test/command-deps';
import { createAssistantSession } from './assistant-session';
import { KEYS_DATABASE } from './keys/vault-names';

const RETITLES: OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: 'First title' } },
  { name: 'text.set', input: { key: 'title', text: 'Second title' } },
];

/** A US states map as the editor holds it after opening a saved file, before its set attaches. */
async function waitingStatesMap(): Promise<StudioProject> {
  const spec: GeoMapSpec = {
    type: 'map',
    data: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
    ],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
    chrome: { title: 'Rates' },
  };
  const project: StudioProject = {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
  };
  return parseProject(serializeProject(attachGeography(project, await loadGeography('us-states'))));
}

/** Answers the endpoint with the recorded retitles, holding the second until `release`. */
function holdSecondCall() {
  const original = globalThis.fetch;
  const responses = recordedCalls(RETITLES);
  const second = Promise.withResolvers<void>();
  let held = false;
  let chatTurn = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith(`${ASSISTANT_HOST}/`)) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    chatTurn += 1;
    if (chatTurn === 2) {
      held = true;
      await second.promise;
    }
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  return { isHeld: () => held, release: () => second.resolve() };
}

test('Boundaries that attach while a reply runs do not stop it, and its changes stay one undo step', async () => {
  await deleteDB(KEYS_DATABASE);
  let state: EditorState = editorReducer(initialEditorState(), {
    type: 'chartOpened',
    project: await waitingStatesMap(),
    revision: 1,
  });
  const deps = commandDeps({
    getState: () => state,
    dispatch(action) {
      state = editorReducer(state, action);
    },
    navigate() {},
  });
  const endpoint = holdSecondCall();
  const session = createAssistantSession({
    commands: deps,
    record: null,
    saveRecord(record: AssistantRecord) {
      state = editorReducer(state, { type: 'assistantRecordChanged', record });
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
    key: 'sk-test',
    baseUrl: `${ASSISTANT_HOST}/v1`,
    model: 'test-model',
    remember: false,
  });

  session.send('Retitle the map twice');
  await expect.poll(endpoint.isHeld).toBe(true);
  expect(needsGeography(state.history.present)).toBe('us-states');
  // What the editor's load listener dispatches when the set finishes loading.
  deps.dispatch({ type: 'boundariesAttached', loaded: await loadGeography('us-states') });
  session.editorChanged();
  expect(needsGeography(state.history.present)).toBeUndefined();
  endpoint.release();

  await expect.poll(() => session.view().running).toBe(false);
  const reply = session.view().transcript.entries.at(-1);
  expect(reply).toMatchObject({
    role: 'assistant',
    status: 'done',
    changes: [
      { operation: 'text.set', label: 'Set the title to “First title”' },
      { operation: 'text.set', label: 'Set the title to “Second title”' },
    ],
  });
  expect(reply).not.toHaveProperty('error');
  expect(state.history.past.map(({ label }) => label)).toEqual([
    'Assistant: Set the title to “First title”',
  ]);
  expect(state.history.present.spec.chrome?.title).toBe('Second title');
  expect(needsGeography(state.history.present)).toBeUndefined();
});
