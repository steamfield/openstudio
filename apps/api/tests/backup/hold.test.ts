/** Checks the write barrier through real store operations and snapshot payloads. */

import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { createBackups } from '../../src/backup';
import { createFileStore } from '../../src/file-store/file-store';

const NOW = Date.parse('2026-12-08T14:03:22.123Z');
const cleanups: (() => Promise<unknown> | undefined)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Creates a temporary folder and registers its cleanup.
 * @throws Filesystem errors when creating the folder fails.
 */
async function temp() {
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-backup-'));
  cleanups.push(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}

/** Creates a real chart store and a fixed-clock backup service.
 * @throws Filesystem and store errors when initialization fails.
 */
async function fixture() {
  const folder = await temp();
  const store = await createFileStore(folder, { now: () => NOW });
  cleanups.push(() => store.close());
  const directory = join(folder, 'backups');
  const backups = createBackups({
    folder,
    directory,
    store,
    db: null,
    now: () => NOW,
    version: 'test',
  });
  return { folder, directory, store, backups };
}

/** Creates valid chart text whose title identifies its revision. */
function chart(title = 'Original') {
  const project = newProject(structuredClone(revenueSpec));
  project.spec.chrome = { ...project.spec.chrome, title };
  return JSON.stringify(project, null, 2);
}

test('hold drains prior writes, allows reads, and defers later puts and watcher changes', async () => {
  const { store, folder } = await fixture();
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const order: string[] = [];
  const before = store.put({ meta: { id: 'one' }, body: chart() }).then(() => {
    order.push('before');
  });
  const held = store.hold(async () => {
    expect((await store.get('one'))?.body).toBe(chart());
    entered.resolve();
    await finish.promise;
    order.push('work');
  });
  const after = store.put({ meta: { id: 'one' }, body: chart('Later') }).then(() => {
    order.push('after');
  });
  await entered.promise;
  await before;
  const previous = await store.list();
  expect(await store.getMeta('one')).toEqual(previous[0]);
  expect(await store.getAssistant('one')).toBeNull();
  const index = await fs.readFile(join(folder, '.openstudio/library.json'), 'utf8');
  const watched = store.changed('one.studio.json').then(() => {
    order.push('watcher');
  });
  expect(order).toEqual(['before']);
  expect(await fs.readFile(join(folder, '.openstudio/library.json'), 'utf8')).toBe(index);
  finish.resolve();
  await held;
  await Promise.all([after, watched]);
  expect(order).toEqual(['before', 'work', 'after', 'watcher']);
  expect((await store.get('one'))?.body).toBe(chart('Later'));
});

test('a failing hold rethrows and releases; a hold after close runs immediately', async () => {
  const { store } = await fixture();
  const cause = new Error('held failure');
  const held = store.hold(async () => {
    throw cause;
  });
  const put = store.put({ meta: { id: 'one' }, body: chart() });
  await expect(held).rejects.toEqual(cause);
  const meta = await put;
  expect(await store.getMeta('one')).toEqual(meta);
  await store.close();
  expect(await store.hold(async () => 'closed work')).toBe('closed work');
});

test('snapshot contains every prior revision and delete, and later puts resolve after take', async () => {
  const { store, backups } = await fixture();
  const ids = Array.from({ length: 10 }, (_, i) => `chart-${i}`);
  for (const id of [...ids, 'deleted']) await store.put({ meta: { id }, body: chart() });
  const order: string[] = [];
  const prior = ids.map((id) => store.put({ meta: { id }, body: chart('Before') }));
  const deleted = store.delete('deleted', NOW);
  const taking = backups.take().then((backup) => {
    order.push('snapshot');
    return backup;
  });
  const later = ids.map((id) =>
    store.put({ meta: { id }, body: chart('After') }).then((meta) => {
      order.push(id);
      return meta;
    }),
  );
  const backup = await taking;
  await Promise.all([...prior, deleted, ...later]);
  expect({ first: order[0], later: order.slice(1).sort() }).toEqual({
    first: 'snapshot',
    later: ids,
  });
  const restored = await createFileStore(backup.path, { now: () => NOW });
  try {
    for (const id of ids) {
      const record = await restored.get(id);
      expect({ body: record?.body, revision: record?.meta.revision }).toEqual({
        body: chart('Before'),
        revision: 2,
      });
    }
    expect((await restored.getMeta('deleted'))?.deletedAt).toBe(NOW);
    expect({
      live: (await fs.readdir(join(backup.path, 'charts'))).sort(),
      trash: await fs.readdir(join(backup.path, '.openstudio/trash')),
    }).toEqual({
      live: ids.map((id) => `${id}.studio.json`),
      trash: ['deleted.studio.json'],
    });
  } finally {
    await restored.close();
  }
});

test('multiple holds serialize without deadlocking intervening writes', async () => {
  const { store } = await fixture();
  const order: string[] = [];
  const first = store.hold(async () => {
    order.push('first');
  });
  const put = store.put({ meta: { id: 'one' }, body: chart() }).then(() => {
    order.push('put');
  });
  const second = store.hold(async () => {
    order.push('second');
  });
  await Promise.all([first, put, second]);
  expect(order).toEqual(['first', 'put', 'second']);
});

test('reads during a pre-hold put drain return the matching body and revision', async () => {
  const folder = await temp();
  const renamed = Promise.withResolvers<void>();
  const finishWrite = Promise.withResolvers<void>();
  const finishHold = Promise.withResolvers<void>();
  let pause = false;
  const store = await createFileStore(folder, {
    now: () => NOW,
    fs: {
      ...fs,
      rename: async (source, target) => {
        await fs.rename(source, target);
        if (pause && String(target) === join(folder, 'charts/one.studio.json')) {
          renamed.resolve();
          await finishWrite.promise;
        }
      },
    },
  });
  cleanups.push(() => store.close());
  await store.put({ meta: { id: 'one' }, body: chart() });
  pause = true;
  const put = store.put({ meta: { id: 'one' }, body: chart('Updated') });
  await renamed.promise;
  const held = store.hold(() => finishHold.promise);
  const record = store.get('one');
  const meta = store.getMeta('one');
  const assistant = store.getAssistant('one');
  const listed = store.list();
  finishWrite.resolve();
  try {
    const expected = await put;
    expect(await record).toEqual({ meta: expected, body: chart('Updated') });
    expect(await meta).toEqual(expected);
    expect(await assistant).toBeNull();
    expect(await listed).toEqual([expected]);
  } finally {
    finishHold.resolve();
    await held;
  }
});
