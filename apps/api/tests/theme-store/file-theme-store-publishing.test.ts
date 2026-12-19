/** Checks theme reads during publication and recovery after failed publication. */
import { expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { reads } from '../file-store/fs-seam';
import { folders, record } from './fixtures';

const fixture = folders();

test('get and list keep the old revision and body until the staged body is published', async () => {
  const folder = await fixture.temp();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let hold = false;
  const store = await fixture.open(folder, {
    fs: {
      ...fs,
      writeFile: async (path, data, options) => {
        if (hold && String(path).includes('themes.json-')) {
          entered.resolve();
          await release.promise;
        }
        return fs.writeFile(path, data, options);
      },
    },
  });
  const input = record();
  const old = { meta: await store.put(input), body: input.body };
  const replacement = record('herald', [], 'Replacement');
  replacement.meta.updatedAt = 200;
  hold = true;
  const saving = store.put(replacement, { expectedRevision: 1 });
  await entered.promise;
  try {
    expect([await store.get('herald'), await store.list()]).toEqual([old, [old]]);
  } finally {
    release.resolve();
    await saving;
  }
  const current = { meta: { ...replacement.meta, revision: 2 }, body: replacement.body };
  expect([await saving, await store.get('herald'), await store.list()]).toEqual([
    current.meta,
    current,
    [current],
  ]);
});

test('a read spanning publication returns the new body with its matching revision', async () => {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let hold = false;
  const store = await fixture.open(await fixture.temp(), {
    fs: {
      ...fs,
      readFile: reads(async (path) => {
        if (hold && path.endsWith('herald.theme.json')) {
          hold = false;
          entered.resolve();
          await release.promise;
        }
      }),
    },
  });
  await store.put(record());
  hold = true;
  const reading = store.get('herald');
  await entered.promise;
  const replacement = record('herald', [], 'Replacement');
  const meta = { ...replacement.meta, revision: 2 };
  try {
    expect(await store.put(replacement, { expectedRevision: 1 })).toEqual(meta);
  } finally {
    release.resolve();
  }
  expect(await reading).toEqual({ meta, body: replacement.body });
});

test.each(['index', 'body'])(
  'a failed %s publication keeps readable metadata and the revision floor',
  async (stage) => {
    const folder = await fixture.temp();
    let fail = false;
    const failure = new Error('Publication failed.');
    const store = await fixture.open(folder, {
      fs: {
        ...fs,
        rename: async (source, target) => {
          if (
            fail &&
            String(target) ===
              join(
                folder,
                stage === 'index' ? '.openstudio/themes.json' : 'themes/herald.theme.json',
              )
          )
            throw failure;
          return fs.rename(source, target);
        },
      },
    });
    const input = record();
    const old = { meta: await store.put(input), body: input.body };
    fail = true;
    await expect(
      store.put(record('herald', [], 'Replacement'), { expectedRevision: 1 }),
    ).rejects.toEqual(failure);
    expect([await store.get('herald'), await store.list()]).toEqual([old, [old]]);
    fail = false;
    const meta = { ...input.meta, revision: 3 };
    expect([await store.put(input, { expectedRevision: 1 }), await store.list()]).toEqual([
      meta,
      [{ meta, body: input.body }],
    ]);
    expect(
      JSON.parse(await fs.readFile(join(folder, '.openstudio/themes.json'), 'utf8')).themes,
    ).toEqual({ herald: { revision: 3, updatedAt: 100, storedAt: expect.any(Number) } });
    fail = true;
    await expect(
      store.put(record('herald', [], 'Another'), { expectedRevision: 3 }),
    ).rejects.toEqual(failure);
    fail = false;
    await store.delete('herald', { expectedRevision: 3 });
    expect([await store.get('herald'), await store.list()]).toEqual([null, []]);
    const recreated = { ...input.meta, revision: 5 };
    expect([await store.put(input, { expectedRevision: null }), await store.list()]).toEqual([
      recreated,
      [{ meta: recreated, body: input.body }],
    ]);
  },
);
