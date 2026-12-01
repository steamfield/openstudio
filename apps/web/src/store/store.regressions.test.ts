/** Reproduces library startup races and storage failure recovery. */

import { Buffer } from 'node:buffer';
import 'fake-indexeddb/auto';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { recordFor } from '@openstudio/library/chart-record';
import { StoreFullError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartRecord, ChartStore } from '@openstudio/library/types';
import { wrap } from 'idb';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { bootstrapLibrary } from '../charts/bootstrap';
import { migrateLegacyDraft } from '../charts/legacy-migration';
import { indexedStore } from '../test/indexed-store';
import { LEGACY_DRAFT_KEY, LIBRARY_MARKER_KEY, legacyStorage } from '../test/legacy-storage';
import { LIBRARY_DB, openStore } from './open-store';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 45 * DAY;
const CUTOFF = NOW - 30 * DAY;
const DRAFT_ID = 'legacy-draft';
const RAW = v1Fixture('line').text;
const DAMAGED = '  { unreadable recovery\n';
const RECOVERY_ID = 'legacy-recovery-123.a';
const RECOVERY_KEY = `${LEGACY_DRAFT_KEY}.recovery.123.a`;
const UNAVAILABLE = 'This browser is not keeping charts. Download projects to save your work.';
const MARKER_DENIED = new DOMException('Marker write denied.', 'QuotaExceededError');
const MARKER_PROBLEM = 'This browser could not migrate its saved drafts. Marker write denied.';
const VERIFY_PROBLEM =
  'This browser could not migrate its saved drafts. Could not verify the saved copy of legacy-draft. The original draft is unchanged.';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function draftRecord(): ChartRecord {
  const project = parseProject(RAW);
  return {
    meta: { ...recordFor(project, null, 100), id: DRAFT_ID },
    body: serializeProject(project),
  };
}

function bootstrapDeps(store: ChartStore, storage = legacyStorage({ [LEGACY_DRAFT_KEY]: RAW })) {
  return {
    openStore: async (): ReturnType<typeof openStore> => ({
      store,
      unavailableReason: null,
      location: { kind: 'browser' },
    }),
    storage,
    now: () => NOW,
  };
}

async function deleteRecord(store: ChartStore, record: ChartRecord, at: number) {
  const meta = await store.put(record);
  await store.delete(meta.id, at);
  return { ...meta, revision: 2, deletedAt: at };
}

async function expectedMarker() {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(RAW));
  return { seeded: true, migratedDraft: Buffer.from(digest).toString('hex') };
}

describe.each([
  ['memory', createMemoryStore],
  ['IndexedDB', indexedStore],
] as const)('%s store', (_kind, makeStore) => {
  it('stores the metadata and body as they were when the write was called', async () => {
    const store = await makeStore();
    const input = chartFixture('original');
    const expected = { meta: { ...input.meta, revision: 1 }, body: input.body };
    const write = store.put(input, { expectedRevision: null });
    input.meta.id = 'changed';
    input.meta.title = 'Changed';
    input.body = '{}';
    expect(await write).toEqual(expected.meta);
    expect(await store.get('original')).toEqual(expected);
    expect(await store.get('changed')).toBeNull();
    expect(await store.list({ includeDeleted: true })).toEqual([expected.meta]);
  });

  it('keeps a new chart live on an unconditional put with an incoming deletion', async () => {
    const store = await makeStore();
    const record = chartFixture();
    const meta = { ...record.meta, revision: 1 };
    record.meta.deletedAt = 500;
    expect(await store.put(record)).toEqual(meta);
    expect(await store.get(meta.id)).toEqual({ meta, body: record.body });
    expect(await store.list()).toEqual([meta]);
    expect(await store.list({ includeDeleted: true })).toEqual([meta]);
  });

  it('ignores incoming deletion on conditional saves and preserves a stored tombstone', async () => {
    const store = await makeStore();
    const record = chartFixture();
    const current = { ...record.meta, revision: 1 };
    record.meta.deletedAt = 500;
    expect(await store.put(record, { expectedRevision: null })).toEqual(current);
    const live = { ...current, revision: 2 };
    expect(await store.put(record, { expectedRevision: current.revision })).toEqual(live);
    expect(await store.list()).toEqual([live]);

    await store.delete(current.id, 200);
    const deleted = { ...live, revision: 4, deletedAt: 200 };
    expect(await store.put(record)).toEqual(deleted);
    expect(await store.list({ includeDeleted: true })).toEqual([deleted]);
    await store.restore(current.id);
    expect(await store.list()).toEqual([{ ...live, revision: 5 }]);
  });

  it('purges unrelated expired charts while a failed marker write holds the legacy draft', async () => {
    const store = await makeStore();
    const deps = bootstrapDeps(store);
    const marker = vi.spyOn(deps.storage, 'setItem').mockImplementation(() => {
      throw MARKER_DENIED;
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const draft = await deleteRecord(store, draftRecord(), CUTOFF - 1);
    const old = await deleteRecord(store, chartFixture('old', { updatedAt: 200 }), CUTOFF - 1);
    const cutoff = await deleteRecord(store, chartFixture('cutoff', { updatedAt: 300 }), CUTOFF);
    const live = await store.put(chartFixture('live', { updatedAt: 400 }));
    expect(await store.list({ includeDeleted: true })).toEqual([live, cutoff, old, draft]);

    await bootstrapLibrary(deps);
    expect(warn.mock.calls).toEqual([[MARKER_PROBLEM, MARKER_DENIED]]);
    expect(await store.list({ includeDeleted: true })).toEqual([live, cutoff, draft]);
    expect(await store.get(old.id)).toBeNull();
    expect(await store.get(DRAFT_ID)).toEqual({ meta: draft, body: draftRecord().body });
    expect(deps.storage.getItem(LIBRARY_MARKER_KEY)).toBeNull();

    marker.mockRestore();
    await bootstrapLibrary(deps);
    expect(await store.list({ includeDeleted: true })).toEqual([live, cutoff]);
    expect(await store.get(DRAFT_ID)).toBeNull();
    expect(JSON.parse(deps.storage.getItem(LIBRARY_MARKER_KEY) ?? 'null')).toEqual(
      await expectedMarker(),
    );
  });
});

it('reports a changed saved draft after a failed marker write and keeps the edit', async () => {
  const store = createMemoryStore();
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: RAW });
  vi.spyOn(storage, 'setItem').mockImplementationOnce(() => {
    throw MARKER_DENIED;
  });
  expect(await migrateLegacyDraft(store, storage, NOW)).toEqual({
    migrated: [DRAFT_ID],
    problem: MARKER_PROBLEM,
    cause: MARKER_DENIED,
  });
  const edited = chartFixture(DRAFT_ID, { title: 'Edited draft', updatedAt: NOW + 1 });
  const editedMeta = await store.put(edited, { expectedRevision: 1 });
  expect(await migrateLegacyDraft(store, storage, NOW)).toEqual({
    migrated: [],
    problem: VERIFY_PROBLEM,
  });
  expect(await store.list({ includeDeleted: true })).toEqual([editedMeta]);
  expect(await store.get(DRAFT_ID)).toEqual({ meta: editedMeta, body: edited.body });
  expect(storage.getItem(LIBRARY_MARKER_KEY)).toBeNull();
  expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(RAW);
});

it('retries an interrupted recovery copy while reporting the edited draft mismatch', async () => {
  const store = await indexedStore();
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: RAW, [RECOVERY_KEY]: DAMAGED });
  const originalPut = IDBObjectStore.prototype.put;
  const interrupted = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'bodies' && value?.id === RECOVERY_ID) throw MARKER_DENIED;
    return originalPut.call(this, value, key);
  });
  expect(await migrateLegacyDraft(store, storage, NOW)).toEqual({
    migrated: [DRAFT_ID],
    problem: 'This browser could not migrate its saved drafts. This browser is out of space.',
    cause: expect.any(StoreFullError),
  });
  expect(await store.get(RECOVERY_ID)).toBeNull();
  interrupted.mockRestore();
  const edited = chartFixture(DRAFT_ID, { title: 'Edited draft', updatedAt: NOW + 1 });
  const editedMeta = await store.put(edited, { expectedRevision: 1 });
  expect(await migrateLegacyDraft(store, storage, NOW)).toEqual({
    migrated: [RECOVERY_ID],
    problem: VERIFY_PROBLEM,
  });
  const recovery = {
    id: RECOVERY_ID,
    title: 'Recovered draft',
    typeLabel: 'Custom chart',
    createdAt: NOW,
    updatedAt: NOW,
    revision: 1,
    bytes: DAMAGED.length,
    formatVersion: null,
    status: 'damaged',
    statusReason: "This chart's file is damaged and cannot be opened here.",
  };
  expect(await store.list({ includeDeleted: true })).toEqual([editedMeta, recovery]);
  expect(await store.get(RECOVERY_ID)).toEqual({ meta: recovery, body: DAMAGED });
  expect(await store.get(DRAFT_ID)).toEqual({ meta: editedMeta, body: edited.body });
  expect(storage.getItem(LIBRARY_MARKER_KEY)).toBeNull();
});

it('does not reinsert a draft purged by another boot while the digest was pending', async () => {
  const store = await indexedStore();
  const deps = bootstrapDeps(store);
  const draft = await deleteRecord(store, draftRecord(), CUTOFF - 1);
  expect(await store.list({ includeDeleted: true })).toEqual([draft]);
  const hashing = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  vi.spyOn(crypto.subtle, 'digest').mockImplementationOnce(async (...args) => {
    hashing.resolve();
    await resume.promise;
    return digest(...args);
  });
  const slow = bootstrapLibrary(deps);
  try {
    await hashing.promise;
    await bootstrapLibrary(deps);
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  } finally {
    resume.resolve();
    await slow;
  }
  expect(await store.list({ includeDeleted: true })).toEqual([]);
  expect(await store.get(DRAFT_ID)).toBeNull();
  expect(JSON.parse(deps.storage.getItem(LIBRARY_MARKER_KEY) ?? 'null')).toEqual(
    await expectedMarker(),
  );
});

it('rejects a read-back copy with the right body and wrong status', async () => {
  const store = createMemoryStore();
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: RAW });
  const record = draftRecord();
  const damaged = await store.put({ ...record, meta: { ...record.meta, status: 'damaged' } });
  expect(await migrateLegacyDraft(store, storage, NOW)).toEqual({
    migrated: [],
    problem: VERIFY_PROBLEM,
  });
  expect(await store.list({ includeDeleted: true })).toEqual([damaged]);
  expect(await store.get(DRAFT_ID)).toEqual({ meta: damaged, body: record.body });
  expect(storage.getItem(LIBRARY_MARKER_KEY)).toBeNull();
});

it('seeds the memory fallback when the localStorage getter is denied', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('Local storage denied.', 'SecurityError');
    },
  });
  onTestFinished(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    vi.unstubAllGlobals();
  });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('indexedDB', undefined);
  const { store } = await bootstrapLibrary({ now: () => NOW });
  const project = newProject(revenueSpec);
  const meta = {
    ...recordFor(project, null, NOW),
    id: 'revenue-sample',
    revision: 1,
    thumbnail: expect.stringContaining('<svg'),
  };
  expect(store.kind).toBe('memory');
  expect(await store.list({ includeDeleted: true })).toEqual([meta]);
  expect(await store.get(meta.id)).toEqual({ meta, body: serializeProject(project) });
});

it('migrates and repairs a malformed library marker on startup', async () => {
  const store = createMemoryStore();
  const storage = legacyStorage({ [LIBRARY_MARKER_KEY]: 'malformed', [LEGACY_DRAFT_KEY]: RAW });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await bootstrapLibrary(bootstrapDeps(store, storage));
  const draft = draftRecord();
  const meta = {
    ...draft.meta,
    revision: 1,
    updatedAt: NOW,
    createdAt: NOW,
    thumbnail: expect.stringContaining('<svg'),
  };
  expect(await store.list({ includeDeleted: true })).toEqual([meta]);
  expect(await store.get(DRAFT_ID)).toEqual({ meta, body: draft.body });
  expect(JSON.parse(storage.getItem(LIBRARY_MARKER_KEY) ?? 'null')).toEqual(await expectedMarker());
});

it('falls back at the open deadline and closes a late IndexedDB connection', async () => {
  const factory = new IDBFactory();
  const blocker = await wrap(factory.open(LIBRARY_DB, 1));
  if (!blocker) throw new Error('The test database did not open.');
  onTestFinished(() => blocker.close());
  const deletion = factory.deleteDatabase(LIBRARY_DB);
  const deleted = wrap(deletion);
  await new Promise<void>((resolve) => deletion.addEventListener('blocked', () => resolve()));

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  let opened: Awaited<ReturnType<typeof openStore>> | undefined;
  const opening = openStore(factory).then((outcome) => {
    opened = outcome;
  });
  try {
    await vi.advanceTimersByTimeAsync(4_999);
    expect(opened).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(opened?.unavailableReason).toBe(UNAVAILABLE);
    expect(opened?.store.kind).toBe('memory');
  } finally {
    blocker.close();
    await deleted;
    await opening;
  }
  const probe = factory.deleteDatabase(LIBRARY_DB);
  expect(
    await new Promise<string>((resolve) => {
      probe.addEventListener('success', () => resolve('deleted'));
      probe.addEventListener('blocked', () => resolve('blocked'));
      probe.addEventListener('error', () => resolve('failed'));
    }),
  ).toBe('deleted');
});

it.each([
  'SecurityError',
  'UnknownError',
])('logs the original %s when opening falls back', async (name) => {
  const factory = new IDBFactory();
  const failure = new DOMException('Storage refused the connection.', name);
  vi.spyOn(factory, 'open').mockImplementation(() => {
    throw failure;
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const { store, unavailableReason } = await openStore(factory);
  expect(store.kind).toBe('memory');
  expect(unavailableReason).toBe(UNAVAILABLE);
  expect(warn.mock.calls).toEqual([['IndexedDB could not open the chart library.', failure]]);
  expect(warn.mock.calls[0]?.[1]).toBe(failure);
});
