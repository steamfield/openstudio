/** Checks attribution collection, purged-id reuse and writes by missing members. */
import { expect, test } from 'bun:test';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { fixture } from './fixture';

const assistant = { sendRows: true, transcript: { entries: [] } };

test('admin purge prunes both whole tables while retaining live and kept deleted charts', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  for (const id of ['purged', 'live', 'kept']) {
    await store.put({ ...chartFixture(id), assistant });
  }
  await store.delete('purged', 50);
  await store.delete('kept', 50);
  const response = await f.request(f.browsers.ada, '/purge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ before: 100, keep: ['kept'] }),
  });
  expect([response.status, await response.json()]).toEqual([200, { purged: 1 }]);
  expect(f.deps.db.query('SELECT * FROM chart_author ORDER BY chartId').all()).toEqual(
    ['kept', 'live'].map((chartId) => ({
      chartId,
      createdBy: f.ada.id,
      updatedBy: f.ada.id,
      updatedAt: 1000,
      createdAt: 1000,
    })),
  );
  expect(f.deps.db.query('SELECT * FROM chart_assistant ORDER BY chartId').all()).toEqual(
    ['kept', 'live'].map((chartId) => ({
      chartId,
      userId: f.ada.id,
      record: JSON.stringify(assistant),
    })),
  );
});

test('startup prune removes orphan authors and assistant rows after a raw startup purge', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  for (const id of ['purged', 'live']) await store.put({ ...chartFixture(id), assistant });
  await f.store.delete('purged', 50);
  await f.store.purge(100);
  f.attribution.prune(new Set((await f.store.list({ includeDeleted: true })).map(({ id }) => id)));
  expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual([
    { chartId: 'live', createdBy: f.ada.id, updatedBy: f.ada.id, updatedAt: 1000, createdAt: 1000 },
  ]);
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([
    { chartId: 'live', userId: f.ada.id, record: JSON.stringify(assistant) },
  ]);
  await f.store.delete('live', 50);
  await f.store.purge(100);
  f.attribution.prune(new Set());
  expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual([]);
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([]);
});

test('recreating a purged id replaces the creator and clears every old assistant row', async () => {
  const f = await fixture();
  const adaStore = f.attribution.storeFor(f.store, f.ada.id);
  await adaStore.put({ ...chartFixture(), assistant });
  await f.request(f.browsers.ada, '/charts/chart-1?at=50', { method: 'DELETE' });
  const response = await f.request(f.browsers.ada, '/purge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ before: 100 }),
  });
  expect([response.status, await response.json()]).toEqual([200, { purged: 1 }]);
  // A raw external purge can also leave rows until startup or a member recreates the id.
  f.deps.db
    .query(
      'INSERT INTO chart_author (chartId, createdBy, updatedBy, updatedAt) VALUES (?, ?, ?, ?)',
    )
    .run('chart-1', f.ada.id, f.ada.id, 1000);
  f.deps.db
    .query('INSERT INTO chart_assistant VALUES (?, ?, ?)')
    .run('chart-1', f.ada.id, JSON.stringify(assistant));
  f.clock.time = 2000;
  const saved = await f.put(f.browsers.bea, chartFixture().body);
  const person = { id: f.bea.id, name: 'Bea' };
  expect([saved.status, await saved.json()]).toEqual([
    200,
    { ...(await f.rawMeta()), createdBy: person, updatedBy: person },
  ]);
  expect(await adaStore.getAssistant('chart-1')).toBeNull();
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([]);
});

test('a missing member still writes a chart with null editor name', async () => {
  const f = await fixture();
  const events: unknown[] = [];
  const unsubscribe = f.store.subscribe((event) => events.push(event));
  const store = f.attribution.storeFor(f.store, 'removed-member');
  const meta = await store.put(chartFixture());
  unsubscribe();
  const person = { id: 'removed-member', name: null };
  expect(meta).toEqual({ ...(await f.rawMeta()), createdBy: person, updatedBy: person });
  expect(events).toEqual([{ id: 'chart-1', revision: 1, editor: person }]);
});

test('a database failure after the file write leaves the saved chart and logs one diagnostic', async () => {
  const f = await fixture();
  f.deps.db.run(
    "CREATE TRIGGER refuse_author BEFORE INSERT ON chart_author BEGIN SELECT RAISE(ABORT, 'private diagnostic'); END",
  );
  const store = f.attribution.storeFor(f.store, f.ada.id);
  const meta = await store.put({ ...chartFixture(), assistant });
  expect(await store.get('chart-1')).toEqual({ meta, body: (await f.rawRecord()).body });
  expect(meta).toEqual(await f.rawMeta());
  expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual([]);
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([]);
  expect(f.logs).toEqual([
    {
      level: 'error',
      time: expect.any(String),
      msg: 'chart saved but attribution could not be recorded',
      errorClass: 'Error',
      message: 'private diagnostic',
      stack: expect.stringContaining('private diagnostic'),
      chartId: 'chart-1',
    },
  ]);
});

test('a refused raw invalid project cannot create author or assistant rows', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  await expect(store.put({ ...chartFixture(), body: '{}', assistant })).rejects.toThrow(
    'Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race',
  );
  expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual([]);
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([]);
});
