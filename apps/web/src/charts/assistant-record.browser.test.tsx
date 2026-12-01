/** Exercises assistant persistence through real browser storage and the chart-session save queue. */

import { parseProject, serializeProject } from '@openstudio/core/project';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { createHttpStore } from '@openstudio/library/http-store';
import type { StoreLocation } from '@openstudio/library/location';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { describeChartStore } from '@openstudio/library/test/describe-chart-store';
import { deleteDB, openDB } from 'idb';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createIndexedDbStore } from '../store/indexeddb-store';
import { localServer } from '../test/local-server';
import { createChartSession, openChart } from './chart-session';

async function browserStore() {
  const name = `assistant-${crypto.randomUUID()}`;
  const db = await openDB(name, 1, {
    upgrade(db) {
      db.createObjectStore('meta', { keyPath: 'id' });
      db.createObjectStore('bodies', { keyPath: 'id' });
    },
  });
  onTestFinished(async () => {
    db.close();
    await deleteDB(name);
  });
  return createIndexedDbStore(db);
}

describeChartStore({ describe, it, expect }, browserStore, 'caller-meta');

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

  it(`refuses to acknowledge a stale ${kind} save until its assistant state is stored`, async () => {
    const { store, record, opened, project, body, storeLocation } = await chartSessionFixture(kind);
    const session = createChartSession(store, opened, undefined, storeLocation);
    const current: AssistantRecord = { sendRows: false, transcript: { entries: [] } };
    const meta = await store.put({ ...record, assistant: current });
    const assistant: AssistantRecord = {
      sendRows: true,
      transcript: { entries: [{ role: 'you', id: 'request', text: 'A new conversation' }] },
    };
    expect(await session.save(project, assistant)).toEqual({ status: 'conflict', current: meta });
    expect(await store.get(opened.id)).toEqual({ meta, body, assistant: current });
    const saved = await session.overwrite(project, assistant);
    const savedMeta = await store.getMeta(opened.id);
    expect(saved).toEqual({ status: 'saved', meta: savedMeta });
    expect(await store.get(opened.id)).toEqual({ meta: savedMeta, body, assistant });
  });
}
