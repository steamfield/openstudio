/** Checks attribution over chart HTTP reads, edits and filesystem changes. */
import { expect, test } from 'bun:test';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { StaleWriteError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { errorFor } from '@openstudio/library/wire';
import { removeMember, renameMember } from '../../../src/accounts/users';
import { ErrorEnvelope } from '../../../src/errors';
import { fixture, reads } from './fixture';

const body = chartFixture().body;

test('Ada creates and Bea updates with the same whole attribution on every HTTP read', async () => {
  const f = await fixture();
  const ada = { id: f.ada.id, name: 'Ada' };
  const bea = { id: f.bea.id, name: 'Bea' };
  const first = await f.put(f.browsers.ada, body);
  const original = { ...(await f.rawMeta()), createdBy: ada, updatedBy: ada };
  expect([first.status, await first.json()]).toEqual([200, original]);
  await reads(f, original);
  f.clock.time = 2000;
  const second = await f.put(
    f.browsers.bea,
    chartFixture('chart-1', { title: 'Revised' }).body,
    '"1"',
  );
  const current = { ...(await f.rawMeta()), createdBy: ada, updatedBy: bea };
  expect([second.status, await second.json()]).toEqual([200, current]);
  await reads(f, current);
});

test('names follow rename and removal while the author row stores only ids and the write time', async () => {
  const f = await fixture();
  await f.put(f.browsers.ada, body);
  f.clock.time = 2000;
  await f.put(f.browsers.bea, body, '"1"');
  renameMember(f.deps.db, f.bea.id, 'Bea Lind', f.deps.clock.now);
  const base = await f.rawMeta();
  const createdBy = { id: f.ada.id, name: 'Ada' };
  await reads(f, { ...base, createdBy, updatedBy: { id: f.bea.id, name: 'Bea Lind' } });
  expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual([
    {
      chartId: 'chart-1',
      createdBy: f.ada.id,
      updatedBy: f.bea.id,
      updatedAt: 2000,
      createdAt: 1000,
    },
  ]);
  removeMember(f.deps.db, f.bea.id, f.deps.sessions.accessChanged);
  await reads(f, { ...base, createdBy, updatedBy: { id: f.bea.id, name: null } });
});

test('legacy charts have no guessed creator after their first member edit', async () => {
  const f = await fixture();
  const legacy = await f.store.put(chartFixture());
  await reads(f, legacy);
  f.clock.time = 2000;
  const response = await f.put(f.browsers.bea, body, '"1"');
  const expected = { ...(await f.rawMeta()), updatedBy: { id: f.bea.id, name: 'Bea' } };
  expect([response.status, await response.json()]).toEqual([200, expected]);
  await reads(f, expected);
});

test('disk edits drop only the last editor until the next member save', async () => {
  const f = await fixture();
  await f.put(f.browsers.ada, body);
  f.clock.time = 2000;
  await writeFile(
    join(f.folder, 'charts/chart-1.studio.json'),
    chartFixture('chart-1', { title: 'Disk' }).body,
  );
  await f.store.changed('chart-1.studio.json');
  const createdBy = { id: f.ada.id, name: 'Ada' };
  await reads(f, { ...(await f.rawMeta()), createdBy });
  f.clock.time = 3000;
  await f.put(f.browsers.ada, body, '"2"');
  await reads(f, { ...(await f.rawMeta()), createdBy, updatedBy: createdBy });
});

test('delete and restore preserve both authors while advancing the revision by two', async () => {
  const f = await fixture();
  const first = await (await f.put(f.browsers.ada, body)).json();
  f.clock.time = 2000;
  expect(
    (await f.request(f.browsers.ada, '/charts/chart-1?at=1500', { method: 'DELETE' })).status,
  ).toBe(204);
  const deleted = await f.request(f.browsers.ada, '/charts/chart-1/meta');
  expect(await deleted.json()).toEqual({ ...first, revision: 2, deletedAt: 1500 });
  expect(
    (await f.request(f.browsers.ada, '/charts/chart-1/restore', { method: 'POST' })).status,
  ).toBe(204);
  await reads(f, { ...first, revision: 3 });
});

test('index rebuild preserves the creator and drops the last editor', async () => {
  const f = await fixture();
  await f.put(f.browsers.ada, body);
  f.clock.time = 4000;
  await rm(join(f.folder, '.openstudio/library.json'));
  await f.reopen();
  await reads(f, { ...(await f.rawMeta()), createdBy: { id: f.ada.id, name: 'Ada' } });
});

test('stale saves return decorated current metadata through the typed wire refusal', async () => {
  const f = await fixture();
  await f.put(f.browsers.ada, body);
  f.clock.time = 2000;
  const current = await (await f.put(f.browsers.bea, body, '"1"')).json();
  const response = await f.put(f.browsers.ada, body, '"1"');
  const envelope = ErrorEnvelope.parse(await response.json());
  expect([response.status, envelope]).toEqual([
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'The chart changed before it could be saved.',
        requestId: 'attribution-test',
        current,
      },
    },
  ]);
  const error = errorFor(response.status, envelope);
  expect(error).toBeInstanceOf(StaleWriteError);
  if (!(error instanceof StaleWriteError)) throw new Error('Expected stale write');
  expect({ message: error.message, current: error.current }).toEqual({
    message: envelope.error.message,
    current,
  });
});

test('refused invalid and stale creates leave the whole authors table empty', async () => {
  const f = await fixture();
  const invalid = await f.put(f.browsers.ada, '{}');
  const invalidEnvelope = ErrorEnvelope.parse(await invalid.json());
  expect([invalid.status, invalidEnvelope]).toEqual([
    422,
    {
      error: {
        code: 'unprocessable',
        message:
          'Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race',
        requestId: 'attribution-test',
      },
    },
  ]);
  const raw = await f.store.put(chartFixture());
  const stale = await f.put(f.browsers.ada, body);
  expect([stale.status, ErrorEnvelope.parse(await stale.json())]).toEqual([
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'The chart changed before it could be saved.',
        requestId: 'attribution-test',
        current: raw,
      },
    },
  ]);
  expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual([]);
});

test('caller metadata cannot spoof attribution or store a shared assistant record', async () => {
  const f = await fixture();
  const inner = createMemoryStore();
  const store = f.attribution.storeFor(inner, f.ada.id);
  const record = chartFixture();
  const spoof = { id: 'spoof', name: 'Spoof' };
  const assistant = { sendRows: true, transcript: { entries: [] } };
  const saved = await store.put(
    { ...record, meta: { ...record.meta, createdBy: spoof, updatedBy: spoof }, assistant },
    { editor: spoof },
  );
  const person = { id: f.ada.id, name: 'Ada' };
  expect(saved).toEqual({ ...record.meta, revision: 1, createdBy: person, updatedBy: person });
  expect(await inner.get('chart-1')).toEqual({
    meta: { ...record.meta, revision: 1 },
    body: record.body,
  });
  expect(await store.get('chart-1')).toEqual({ meta: saved, body: record.body, assistant });
});

test('an index rebuild uses the recorded creation time and keeps the creator', async () => {
  const f = await fixture();
  await f.attribution.storeFor(f.store, f.ada.id).put(chartFixture());
  const saved = await f.rawMeta();
  expect(f.attribution.createdAtFor(saved.id)).toBe(saved.createdAt);
  expect(f.attribution.createdAtFor('missing')).toBeUndefined();
  await f.store.close();
  await rm(join(f.folder, '.openstudio/library.json'));
  f.clock.time = 4000;
  await f.reopen();
  const raw = await f.rawMeta();
  expect(raw).toEqual({ ...saved, updatedAt: 4000 });
  await reads(f, { ...raw, createdBy: { id: f.ada.id, name: 'Ada' } });
});
