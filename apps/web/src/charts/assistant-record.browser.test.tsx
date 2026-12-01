/** Exercises assistant persistence through real browser storage and the chart-session save queue. */

import { parseProject, serializeProject } from '@openstudio/core/project';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { createHttpStore } from '@openstudio/library/http-store';
import type { StoreLocation } from '@openstudio/library/location';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { deleteDB, openDB } from 'idb';
import { expect, it, onTestFinished, vi } from 'vitest';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { localServer } from '../test/local-server';
import { createChartSession, openChart } from './chart-session';

async function browserStore() {
  await deleteDB(LIBRARY_DB);
  onTestFinished(() => deleteDB(LIBRARY_DB));
  const opened = await openStore();
  if (opened.unavailableReason) throw new Error(opened.unavailableReason);
  return opened.store;
}

async function chartSessionFixture(kind: 'browser' | 'folder') {
  const local = kind === 'folder' ? await localServer() : undefined;
  const store = local
    ? createHttpStore(location.origin, {
        fetch,
        token: { currentToken: () => local.token, refreshToken: async () => null },
      })
    : await browserStore();
  const record = chartFixture();
  await store.put(record);
  const opened = await openChart(store, record.meta.id);
  if (opened.status !== 'ready') throw new Error('Expected a readable chart.');
  const project = parseProject(record.body);
  const body = kind === 'browser' ? serializeProject(project) : JSON.stringify(project, null, 2);
  const storeLocation: StoreLocation = local
    ? { kind: 'folder', path: local.folder }
    : { kind: 'browser' };
  return { store, record, opened, project, body, storeLocation };
}

for (const kind of ['browser', 'folder'] as const) {
  it(`autosave carries the current rows switch and transcript across a reopen in a ${kind}`, async () => {
    const { store, opened, project, body, storeLocation } = await chartSessionFixture(kind);
    let assistant: AssistantRecord = {
      sendRows: false,
      transcript: { entries: [{ role: 'you', id: 'request', text: 'Make the title clearer' }] },
    };
    const session = createChartSession(
      store,
      opened,
      { now: () => 200, assistant: () => assistant },
      storeLocation,
    );
    const firstSave = await session.save(project);
    expect(firstSave).toEqual({ status: 'saved', meta: await store.getMeta(opened.id) });
    expect(await store.get(opened.id)).toEqual({
      meta: await store.getMeta(opened.id),
      body,
      assistant,
    });
    assistant = {
      sendRows: true,
      transcript: {
        entries: [
          ...assistant.transcript.entries,
          { role: 'assistant', id: 'reply', text: 'Done', changes: [], status: 'done' },
        ],
      },
    };
    await session.overwrite(project);
    const stored = (await store.get(opened.id))!;
    expect(stored).toEqual({
      meta: stored.meta,
      body,
      assistant,
    });
    expect(await openChart(store, opened.id)).toEqual({
      status: 'ready',
      id: opened.id,
      project,
      revision: stored.meta.revision,
      assistant,
    });
  });

  it(`saves assistant state after an identical ${kind} chart was already saved`, async () => {
    const { store, record, opened, project, body, storeLocation } = await chartSessionFixture(kind);
    const session = createChartSession(store, opened, undefined, storeLocation);
    const current: AssistantRecord = { sendRows: false, transcript: { entries: [] } };
    const meta = await store.put({ ...record, assistant: current });
    const assistant: AssistantRecord = {
      sendRows: true,
      transcript: { entries: [{ role: 'you', id: 'request', text: 'A new conversation' }] },
    };
    expect(await session.save(project, assistant)).toEqual({ status: 'saved', meta });
    expect(await store.get(opened.id)).toEqual({ meta, body, assistant });
  });
}

it('omits a malformed IndexedDB record and preserves its raw value on a later chart save', async () => {
  const store = await browserStore();
  const record = chartFixture();
  const meta = await store.put(record);
  const malformed = { sendRows: 'Private malformed content' };
  const db = await openDB(LIBRARY_DB);
  onTestFinished(() => db.close());
  await db.put('bodies', { id: meta.id, body: record.body, assistant: malformed });
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warnings.mockRestore());
  expect(await store.get(meta.id)).toEqual({ meta, body: record.body });
  expect(warnings.mock.calls).toEqual([
    ['Could not read the chart assistant record.', { errorClass: 'AssistantRecordError' }],
  ]);
  const nextMeta = await store.put(record);
  expect(await db.get('bodies', meta.id)).toEqual({
    id: meta.id,
    body: record.body,
    assistant: malformed,
  });
  expect(await store.get(meta.id)).toEqual({ meta: nextMeta, body: record.body });
});

it('refuses malformed HTTP assistant state before writing any chart content', async () => {
  const { store, record, opened } = await chartSessionFixture('folder');
  const original = await store.get(opened.id);
  const write = store.put({
    ...record,
    body: serializeProject({
      ...opened.project,
      spec: { ...opened.project.spec, title: 'Must not be saved' },
    }),
    assistant: JSON.parse('{"sendRows":"wrong"}'),
  });
  await expect(write).rejects.toMatchObject({
    name: 'AssistantRecordError',
    message: 'The assistant "sendRows" field must be true or false.',
  });
  expect(await store.get(opened.id)).toEqual(original);
});

it('retries only assistant state after its HTTP PUT fails with the chart already saved', async () => {
  const local = await localServer();
  let failAssistant = false;
  const store = createHttpStore(location.origin, {
    token: { currentToken: () => local.token, refreshToken: async () => null },
    fetch: async (input, init) =>
      failAssistant && init?.method === 'PUT' && String(input).endsWith('/assistant')
        ? Response.json(
            { error: { code: 'insufficient_storage', message: 'Assistant storage is full.' } },
            { status: 507 },
          )
        : fetch(input, init),
  });
  const record = chartFixture();
  await store.put(record);
  const opened = await openChart(store, record.meta.id);
  if (opened.status !== 'ready') throw new Error('Expected a readable chart.');
  const project = {
    ...opened.project,
    spec: { ...opened.project.spec, title: 'Saved before assistant failure' },
  };
  const assistant: AssistantRecord = { sendRows: true, transcript: { entries: [] } };
  const session = createChartSession(
    store,
    opened,
    { now: () => 1, assistant: () => assistant },
    { kind: 'folder', path: local.folder },
  );
  failAssistant = true;
  const write = store.put(
    { meta: record.meta, body: serializeProject(project), assistant },
    { expectedRevision: opened.revision },
  );
  await expect(write).rejects.toMatchObject({
    name: 'StoreFullError',
    message: 'Assistant storage is full.',
  });
  const meta = await store.getMeta(opened.id);
  expect(await store.get(opened.id)).toEqual({ meta, body: JSON.stringify(project, null, 2) });
  expect(await session.save(project)).toEqual({
    status: 'full',
    message: 'This computer is out of disk space',
  });
  failAssistant = false;
  expect(await session.save(project)).toEqual({ status: 'saved', meta });
  expect(await store.get(opened.id)).toEqual({
    meta,
    body: JSON.stringify(project, null, 2),
    assistant,
  });
});

const clearedRecord: AssistantRecord = {
  sendRows: true,
  transcript: { entries: [{ role: 'you', id: 'request', text: 'Before import' }] },
};

for (const kind of ['browser', 'folder'] as const) {
  for (const mode of ['save', 'overwrite', 'conflict'] as const) {
    it(`clears the assistant record when the ${mode} getter returns null in a ${kind}`, async () => {
      const { store, record, opened, project, body, storeLocation } =
        await chartSessionFixture(kind);
      await store.putAssistant(opened.id, clearedRecord);
      const withRecord = await openChart(store, opened.id);
      if (withRecord.status !== 'ready') throw new Error('Expected a readable chart.');
      expect(withRecord.assistant).toEqual(clearedRecord);
      const session = createChartSession(
        store,
        withRecord,
        { now: () => 200, assistant: () => null },
        storeLocation,
      );
      if (mode === 'conflict') await store.put({ ...record, assistant: clearedRecord });
      const saved =
        mode === 'overwrite' ? await session.overwrite(project) : await session.save(project);
      expect(saved).toEqual({ status: 'saved', meta: await store.getMeta(opened.id) });
      expect(await store.get(opened.id)).toEqual({ meta: await store.getMeta(opened.id), body });
      expect(await openChart(store, opened.id)).toEqual({
        status: 'ready',
        id: opened.id,
        project,
        revision: (await store.getMeta(opened.id))?.revision,
      });
    });
  }
}

it('sends no assistant request when a folder chart without a record saves with a null getter', async () => {
  const requests = vi.spyOn(globalThis, 'fetch');
  onTestFinished(() => requests.mockRestore());
  const { store, opened, project, body, storeLocation } = await chartSessionFixture('folder');
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, assistant: () => null },
    storeLocation,
  );
  requests.mockClear();
  const saved = await session.save(project);
  const paths = requests.mock.calls.map(([input, init]) => {
    const request = new Request(input, init);
    return `${request.method} ${new URL(request.url).pathname}`;
  });
  expect(saved).toEqual({ status: 'saved', meta: await store.getMeta(opened.id) });
  expect(paths).toEqual([
    `GET /_studio/v1/charts/${opened.id}/meta`,
    `PUT /_studio/v1/charts/${opened.id}`,
  ]);
  expect(await store.get(opened.id)).toEqual({ meta: await store.getMeta(opened.id), body });
});

it('clears a record another tab stored after open when overwriting with a null getter', async () => {
  const { store, opened, project, body, storeLocation } = await chartSessionFixture('folder');
  expect(opened.assistant).toBeUndefined();
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, assistant: () => null },
    storeLocation,
  );
  await store.putAssistant(opened.id, clearedRecord);
  const saved = await session.overwrite(project);
  expect(saved).toEqual({ status: 'saved', meta: await store.getMeta(opened.id) });
  expect(await store.get(opened.id)).toEqual({ meta: await store.getMeta(opened.id), body });
});
