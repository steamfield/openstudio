/** Exercises upload age limits, queue draining and filesystem failures with real files. */
import { expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { StoreFullError } from '@openstudio/library/errors';
import { folders, record } from './fixtures';

const fixture = folders();

test.each(['ENOSPC', 'EDQUOT'])(
  'keeps the body, index and font intact on %s during a body write',
  async (code) => {
    const folder = await fixture.temp();
    let fail = false;
    const failure = Object.assign(new Error('disk quota reached'), { code });
    const store = await fixture.open(folder, {
      fs: {
        ...fs,
        writeFile: async (path, data, options) => {
          if (fail && String(path).includes('herald.theme.json-')) {
            await fs.writeFile(path, 'partial', options);
            throw failure;
          }
          return fs.writeFile(path, data, options);
        },
      },
    });
    const id = await store.putAsset(new Blob(['abc']));
    const input = record('herald', [id]);
    const meta = await store.put(input);
    const index = await fs.readFile(join(folder, '.openstudio/themes.json'), 'utf8');
    fail = true;
    const saving = store.put(record('herald', [], 'Replacement'), { expectedRevision: 1 });
    await expect(saving).rejects.toEqual(
      new StoreFullError('The chart folder is full. Free some space and try again.', {
        cause: failure,
      }),
    );
    expect(await store.get('herald')).toEqual({ meta, body: input.body });
    expect(await fs.readFile(join(folder, '.openstudio/themes.json'), 'utf8')).toBe(index);
    expect(await (await store.getAsset(id))?.text()).toBe('abc');
    expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
    fail = false;
    expect(await store.put(input, { expectedRevision: 1 })).toEqual({ ...meta, revision: 2 });
  },
);

test('propagates unexpected filesystem errors without changing the earlier body', async () => {
  const folder = await fixture.temp();
  let fail = false;
  const failure = Object.assign(new Error('storage unavailable'), { code: 'EIO' });
  const store = await fixture.open(folder, {
    fs: {
      ...fs,
      writeFile: async (path, data, options) => {
        if (fail && String(path).includes('herald.theme.json-')) throw failure;
        return fs.writeFile(path, data, options);
      },
    },
  });
  const meta = await store.put(record());
  fail = true;
  await expect(store.put(record())).rejects.toEqual(failure);
  expect(await store.get('herald')).toEqual({ meta, body: record().body });
});

test('sweeps only unreferenced uploads strictly older than one day at open', async () => {
  const folder = await fixture.temp();
  let now = 100_000_000;
  const store = await fixture.open(folder, { now: () => now });
  const old = await store.putAsset(new Blob(['old']));
  const referenced = await store.putAsset(new Blob(['referenced']));
  await store.put(record('herald', [referenced]));
  now += 3_600_000;
  const boundary = await store.putAsset(new Blob(['boundary']));
  now += 23 * 3_600_000;
  const recent = await store.putAsset(new Blob(['recent']));
  now += 3_600_000;
  await store.close();
  const reopened = await fixture.open(folder, { now: () => now });
  expect(await reopened.getAsset(old)).toBeNull();
  expect(await (await reopened.getAsset(recent))?.text()).toBe('recent');
  expect(await (await reopened.getAsset(referenced))?.text()).toBe('referenced');
  expect(await (await reopened.getAsset(boundary))?.text()).toBe('boundary');
  expect((await fs.readdir(join(folder, 'themes/assets'))).sort()).toEqual(
    [recent, referenced, boundary].map((id) => `${id}.woff2`).sort(),
  );
});

test('keeps a same-millisecond re-upload pending after its previous reference is removed', async () => {
  const store = await fixture.open(await fixture.temp(), { now: () => 100 });
  const id = await store.putAsset(new Blob(['abc']));
  await store.put(record('herald', [id]));
  await store.putAsset(new Blob(['abc']));
  await store.put(record());
  expect(await (await store.getAsset(id))?.text()).toBe('abc');
  await store.put(record('herald', [id]));
  await store.delete('herald');
  expect(await store.getAsset(id)).toBeNull();
});

test('drains uploads, defaults and body writes before close resolves', async () => {
  const folder = await fixture.temp();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const store = await fixture.open(folder, {
    fs: {
      ...fs,
      writeFile: async (path, data, options) => {
        if (String(path).includes('herald.theme.json-')) {
          started.resolve();
          await release.promise;
        }
        return fs.writeFile(path, data, options);
      },
    },
  });
  const upload = store.putAsset(new Blob(['abc']));
  const setting = store.setDefaultId('herald');
  const saving = store.put(record());
  await started.promise;
  let closed = false;
  const closing = store.close().then(() => {
    closed = true;
  });
  try {
    expect({
      body: await store.get('herald'),
      defaultId: await store.getDefaultId(),
      closed,
    }).toEqual({
      body: null,
      defaultId: 'herald',
      closed: false,
    });
  } finally {
    release.resolve();
    await Promise.all([upload, setting, saving]);
  }
  await closing;
  const meta = await saving;
  await setting;
  const id = await upload;
  expect(closed).toBe(true);
  const reopened = await fixture.open(folder);
  expect(await reopened.list()).toEqual([{ meta, body: record().body }]);
  expect(await (await reopened.getAsset(id))?.text()).toBe('abc');
});

test('rebuilds an unreadable index while preserving theme files and uploads', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const input = record();
  await store.put(input);
  await store.close();
  const { reads } = await import('../file-store/fs-seam');
  const reopened = await fixture.open(folder, {
    fs: {
      ...fs,
      readFile: reads(async (path) => {
        if (path.endsWith('/themes.json'))
          throw Object.assign(new Error('unreadable index'), { code: 'EACCES' });
      }),
    },
  });
  const updatedAt = (await fs.lstat(join(folder, 'themes/herald.theme.json'))).mtimeMs;
  expect(await reopened.list()).toEqual([
    { meta: { ...input.meta, revision: 1, updatedAt }, body: input.body },
  ]);
});
