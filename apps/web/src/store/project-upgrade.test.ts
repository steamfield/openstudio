/** Verifies the browser library's move to schema 2: filing that persists and search backfill. */
import 'fake-indexeddb/auto';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { recordFor } from '@openstudio/library/chart-record';
import { StaleWriteError, StoreFullError } from '@openstudio/library/errors';
import { searchFields } from '@openstudio/library/search-fields';
import { chartFixture, pendingChartFixture } from '@openstudio/library/test/chart-fixtures';
import { thumbnailFor } from '@openstudio/library/thumbnail';
import type { ChartMeta, ChartRecord, ChartStore } from '@openstudio/library/types';
import { wrap } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY_DB, openStore } from './open-store';

/** A row written before search fields existed, whatever `recordFor` writes today. */
function olderRow(id: string, fields: Partial<ChartMeta> = {}, body?: string): ChartRecord {
  const { meta, body: raw } = chartFixture(id, fields, body);
  const { search: _search, ...older } = meta;
  return { meta: { ...older, revision: 3 }, body: raw };
}

function indexed(record: ChartRecord): ChartMeta {
  return { ...record.meta, search: searchFields(parseProject(record.body)) };
}

/** Writes `records` into a library at schema version 1, as builds before projects left it. */
async function versionOneLibrary(factory: IDBFactory, records: ChartRecord[]) {
  const request = factory.open(LIBRARY_DB, 1);
  request.addEventListener('upgradeneeded', () => {
    const db = request.result;
    db.createObjectStore('meta', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
    db.createObjectStore('bodies', { keyPath: 'id' });
  });
  const db = await wrap(request);
  if (!db) throw new Error('The version-one library did not open.');
  const tx = db.transaction(['meta', 'bodies'], 'readwrite');
  await Promise.all([
    ...records.flatMap(({ meta, body }) => [
      tx.objectStore('meta').put(meta),
      tx.objectStore('bodies').put({ id: meta.id, body }),
    ]),
    tx.done,
  ]);
  db.close();
}

async function browserStore(factory: IDBFactory): Promise<ChartStore> {
  const { store } = await openStore(factory);
  expect(store.kind).toBe('indexeddb');
  return store;
}

async function backfill(store: ChartStore, signal = new AbortController().signal) {
  const steps: [number, number][] = [];
  if (!store.backfillSearch) throw new Error('The browser store offers no search backfill.');
  await store.backfillSearch((done, total) => steps.push([done, total]), signal);
  return steps;
}

async function stored(store: ChartStore) {
  const metas = await store.list({ includeDeleted: true });
  return Promise.all(metas.map(async ({ id }) => store.get(id)));
}

const LIVE = olderRow('live', { updatedAt: 300 });
const TRASHED = olderRow('trashed', { updatedAt: 200, deletedAt: 250 });
const DAMAGED = olderRow('damaged', {
  updatedAt: 100,
  status: 'damaged',
  statusReason: "This chart's file is damaged and cannot be opened here.",
  formatVersion: null,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('browser library schema upgrade', () => {
  it('opens a version-one library in place with every chart as stored and no projects', async () => {
    const factory = new IDBFactory();
    await versionOneLibrary(factory, [LIVE, TRASHED, DAMAGED]);
    const store = await browserStore(factory);
    expect([await stored(store), await store.projects.list()]).toEqual([
      [LIVE, TRASHED, DAMAGED],
      [],
    ]);
  });

  it('keeps projects and filing after reopening and joins them on stale and forged saves', async () => {
    const factory = new IDBFactory();
    await versionOneLibrary(factory, [LIVE]);
    const first = await browserStore(factory);
    const project = await first.projects.create({ name: 'Schools', note: 'Runs Sunday.' });
    await first.projects.move(LIVE.meta.id, project.id);

    const reopened = await browserStore(factory);
    const filed = { ...LIVE.meta, projectId: project.id };
    expect([await reopened.projects.list(), await reopened.list()]).toEqual([[project], [filed]]);
    const stale = reopened.put(LIVE, { expectedRevision: LIVE.meta.revision - 1 });
    await expect(stale).rejects.toBeInstanceOf(StaleWriteError);
    await expect(stale).rejects.toHaveProperty('current', filed);
    const forged = { ...LIVE, meta: { ...LIVE.meta, projectId: 'elsewhere' } };
    const saved = await reopened.put(forged, { expectedRevision: LIVE.meta.revision });
    const current = { ...filed, revision: LIVE.meta.revision + 1 };
    expect([saved, await reopened.getMeta(LIVE.meta.id)]).toEqual([current, current]);
  });

  it('lists a chart whose id names an object method as unfiled', async () => {
    const factory = new IDBFactory();
    const named = olderRow('constructor');
    await versionOneLibrary(factory, [named, LIVE]);
    const store = await browserStore(factory);
    const project = await store.projects.create({ name: 'Schools' });
    await store.projects.move(LIVE.meta.id, project.id);
    expect(await store.list()).toEqual([{ ...LIVE.meta, projectId: project.id }, named.meta]);
  });
});

describe('browser search backfill', () => {
  it('replaces old previews once without touching revisions, edit times, bodies or waiting tables', async () => {
    const factory = new IDBFactory();
    const legacy = chartFixture('legacy', {
      updatedAt: 400,
      revision: 3,
      thumbnail: '<svg viewBox="0 0 128 80"/>',
    });
    const waiting = pendingChartFixture('waiting');
    const thumbnail = thumbnailFor(parseProject(legacy.body).spec);
    expect(thumbnail).toContain('viewBox="0 0 560 350"');
    await versionOneLibrary(factory, [legacy, waiting]);
    const store = await browserStore(factory);
    expect(await backfill(store)).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(await stored(store)).toEqual([
      { ...legacy, meta: { ...legacy.meta, thumbnail } },
      waiting,
    ]);
    expect(await backfill(store)).toEqual([]);
  });

  it('remembers an oversized table fallback without reading the body on every visit', async () => {
    const factory = new IDBFactory();
    const table = newProject(tableSpec(Array.from({ length: 2001 }, (_, i) => ({ Rank: i + 1 }))));
    const record = { meta: recordFor(table, null, 100), body: serializeProject(table) };
    await versionOneLibrary(factory, [record]);
    const store = await browserStore(factory);
    expect(await backfill(store)).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(await stored(store)).toEqual([{ ...record, meta: { ...record.meta, thumbnail: '' } }]);
    expect(await backfill(store)).toEqual([]);
  });

  it('fills older readable rows, Trash included, without editing revisions, bodies or filing', async () => {
    const factory = new IDBFactory();
    const current = { ...indexed(olderRow('current')), updatedAt: 50 };
    const currentRow = { meta: current, body: chartFixture('current').body };
    await versionOneLibrary(factory, [LIVE, TRASHED, DAMAGED, currentRow]);
    const store = await browserStore(factory);
    const project = await store.projects.create({ name: 'Schools' });
    await store.projects.move(LIVE.meta.id, project.id);

    expect(await backfill(store)).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
    expect(await stored(store)).toEqual([
      { ...LIVE, meta: { ...indexed(LIVE), projectId: project.id } },
      { ...TRASHED, meta: indexed(TRASHED) },
      DAMAGED,
      currentRow,
    ]);
    expect(await backfill(store)).toEqual([]);
  });

  it('indexes only the title of a corrupt body once and fills the rest', async () => {
    const factory = new IDBFactory();
    const corrupt = olderRow('corrupt', { updatedAt: 400 }, '{ not a project');
    await versionOneLibrary(factory, [corrupt, LIVE]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = await browserStore(factory);
    expect(await backfill(store)).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
    expect(await stored(store)).toEqual([
      {
        ...corrupt,
        meta: {
          ...corrupt.meta,
          search: { description: '', notes: '', source: '', byline: '', columns: [] },
        },
      },
      { ...LIVE, meta: indexed(LIVE) },
    ]);
    expect(await backfill(store)).toEqual([]);
    expect(warn.mock.calls).toEqual([
      [
        'Could not read a chart body to index it for search.',
        { id: 'corrupt', errorClass: 'SyntaxError' },
      ],
    ]);
  });

  it('stops with the abort reason and leaves the remaining rows for the next run', async () => {
    const factory = new IDBFactory();
    await versionOneLibrary(factory, [LIVE, TRASHED]);
    const store = await browserStore(factory);
    const controller = new AbortController();
    const reason = new DOMException('Library closed.', 'AbortError');
    if (!store.backfillSearch) throw new Error('The browser store offers no search backfill.');
    const steps: [number, number][] = [];
    const run = store.backfillSearch((done, total) => {
      steps.push([done, total]);
      if (done === 1) controller.abort(reason);
    }, controller.signal);
    await expect(run).rejects.toBe(reason);
    expect(steps).toEqual([
      [0, 2],
      [1, 2],
    ]);
    // Rows are read in key order, so the live chart is filled before the trashed one.
    expect(await stored(store)).toEqual([{ ...LIVE, meta: indexed(LIVE) }, TRASHED]);
    expect(await backfill(store)).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(await stored(store)).toEqual([
      { ...LIVE, meta: indexed(LIVE) },
      { ...TRASHED, meta: indexed(TRASHED) },
    ]);
  });

  it('keeps the quota failure as the cause when the browser refuses a backfill write', async () => {
    const factory = new IDBFactory();
    await versionOneLibrary(factory, [LIVE]);
    const store = await browserStore(factory);
    const quota = new DOMException('Browser quota reached', 'QuotaExceededError');
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value,
      key,
    ) {
      if (this.name === 'meta') throw quota;
      return put.call(this, value, key);
    });
    const run = backfill(store);
    await expect(run).rejects.toBeInstanceOf(StoreFullError);
    await expect(run).rejects.toHaveProperty('cause', quota);
    vi.restoreAllMocks();
    expect(await stored(store)).toEqual([LIVE]);
  });
});
