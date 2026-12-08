/** Exercises theme filesystem safety, upload maintenance and lifecycle refusals. */
import { expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { StoreUnavailableError } from '@openstudio/library/errors';
import { folders, record } from './fixtures';

const fixture = folders();

test('refuses theme ids longer than 100 characters without writing', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  await expect(store.put(record('a'.repeat(150)))).rejects.toEqual(
    new ThemeFormatError(
      'Theme ids can be at most 100 characters: lowercase letters, digits and hyphens.',
    ),
  );
  expect(await store.list()).toEqual([]);
  expect(await fs.readdir(join(folder, 'themes'))).toEqual(['assets']);
  const input = record('a'.repeat(100));
  const meta = { ...input.meta, revision: 1 };
  expect(await store.put(input)).toEqual(meta);
  expect(await store.list()).toEqual([{ meta, body: input.body }]);
});

test('does not read symlinked assets or directories as font files', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const id = await store.putAsset(new Blob(['abc']));
  const path = join(folder, 'themes/assets', `${id}.woff2`);
  const outside = join(await fixture.temp(), 'secret');
  await fs.writeFile(outside, 'outside data');
  await fs.unlink(path);
  await fs.symlink(outside, path);
  expect(await store.getAsset(id)).toBeNull();
  await fs.unlink(path);
  await fs.mkdir(path);
  expect(await store.getAsset(id)).toBeNull();
});

test('sweeps stale uploads while the store stays open', async () => {
  const folder = await fixture.temp();
  let now = 100_000_000;
  const store = await fixture.open(folder, { now: () => now });
  const old = await store.putAsset(new Blob(['old']));
  const referenced = await store.putAsset(new Blob(['referenced']));
  await store.put(record('herald', [referenced]));
  now += 3_600_000;
  const boundary = await store.putAsset(new Blob(['boundary']));
  now += 24 * 3_600_000;
  const recent = await store.putAsset(new Blob(['recent']));
  expect((await fs.readdir(join(folder, 'themes/assets'))).sort()).toEqual(
    [old, referenced, boundary, recent].map((id) => `${id}.woff2`).sort(),
  );
  await store.sweep();
  expect((await fs.readdir(join(folder, 'themes/assets'))).sort()).toEqual(
    [referenced, boundary, recent].map((id) => `${id}.woff2`).sort(),
  );
});

test.each<{ method: 'put' | 'delete' | 'putAsset' | 'setDefaultId' | 'sweep' }>([
  { method: 'put' },
  { method: 'delete' },
  { method: 'putAsset' },
  { method: 'setDefaultId' },
  { method: 'sweep' },
])('refuses $method after close', async ({ method }) => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const input = record();
  const meta = await store.put(input);
  await store.setDefaultId('herald');
  const index = await fs.readFile(join(folder, '.openstudio/themes.json'), 'utf8');
  await store.close();
  const actions = {
    put: () => store.put(input),
    delete: () => store.delete('herald'),
    putAsset: () => store.putAsset(new Blob(['abc'])),
    setDefaultId: () => store.setDefaultId(null),
    sweep: () => store.sweep(),
  };
  await expect(actions[method]()).rejects.toEqual(
    new StoreUnavailableError('The theme store is closed.'),
  );
  expect(await store.list()).toEqual([{ meta, body: input.body }]);
  expect(await store.getDefaultId()).toBe('herald');
  expect(await fs.readFile(join(folder, '.openstudio/themes.json'), 'utf8')).toBe(index);
  expect(await fs.readdir(join(folder, 'themes/assets'))).toEqual([]);
});

test('queues the sweep behind an upload already in progress', async () => {
  const folder = await fixture.temp();
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  let uploading = false;
  let pause = false;
  const store = await fixture.open(folder, {
    now: () => {
      if (uploading) throw new Error('Sweep started before the upload finished.');
      return 100;
    },
    fs: {
      ...fs,
      writeFile: async (path, data, options) => {
        if (pause && String(path).includes('.woff2-')) {
          uploading = true;
          entered.resolve();
          await finish.promise;
          uploading = false;
        }
        return fs.writeFile(path, data, options);
      },
    },
  });
  const old = await store.putAsset(new Blob(['old']));
  pause = true;
  const upload = store.putAsset(new Blob(['abc']));
  await entered.promise;
  const sweeping = store.sweep().catch((error: unknown) => error);
  finish.resolve();
  const id = await upload;
  expect(await sweeping).toBeUndefined();
  expect((await fs.readdir(join(folder, 'themes/assets'))).sort()).toEqual(
    [old, id].map((id) => `${id}.woff2`).sort(),
  );
});
