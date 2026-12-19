/** Runs the shared theme store contract on the file store and covers its disk, index and recovery behavior. */
import { Database } from 'bun:sqlite';
import { describe, expect, it, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { describeThemeStore } from '@openstudio/library/test/describe-theme-store';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';
import type { ThemeMeta } from '@openstudio/library/theme-types';
import { defaultThemeId, setDefaultThemeId } from '../../src/accounts/workspace-settings';
import { migrate } from '../../src/db/migrate';
import { MIGRATIONS } from '../../src/db/migrations';
import { atomicWrite } from '../../src/file-store/io';
import { createLogger } from '../../src/logging';
import { reads } from '../file-store/fs-seam';
import { folders, record } from './fixtures';

const fixture = folders();

describeThemeStore({ describe, it, expect }, async () => fixture.open(await fixture.temp()));

test('persists themes, tombstones, font bytes and a SQLite workspace default across reopen', async () => {
  const folder = await fixture.temp();
  const db = new Database(':memory:', { strict: true });
  try {
    migrate(db, MIGRATIONS);
    const defaults = {
      get: () => defaultThemeId(db),
      set: (id: string | null) => setDefaultThemeId(db, id),
    };
    const first = await fixture.open(folder, { defaults });
    const id = await first.putAsset(new Blob(['abc']));
    const herald = record('herald', [id]);
    const meta = await first.put(herald);
    await first.put(record('ledger'));
    await first.delete('ledger');
    await first.setDefaultId('herald');
    await first.close();
    const reopened = await fixture.open(folder, { defaults });
    expect(await reopened.list()).toEqual([{ meta, body: herald.body }]);
    expect(await reopened.get('herald')).toEqual({ meta, body: herald.body });
    const asset = await reopened.getAsset(id);
    if (!asset) throw new Error('Expected the persisted font.');
    expect(new Uint8Array(await asset.arrayBuffer())).toEqual(new TextEncoder().encode('abc'));
    expect(await reopened.getDefaultId()).toBe('herald');
    expect(await reopened.put(record('ledger'), { expectedRevision: null })).toEqual({
      ...record('ledger').meta,
      revision: 2,
    });
  } finally {
    db.close();
  }
});

test.each([
  'missing',
  '{broken',
  '{"version":1,"themes":{},"assets":{},"extra":true}',
  '{"version":1,"themes":{"herald":{"revision":-1,"updatedAt":1,"storedAt":1}},"assets":{}}',
  '{"version":1,"themes":{"herald":{"revision":1,"updatedAt":1,"storedAt":1,"extra":true}},"assets":{}}',
  `{"version":1,"themes":{},"assets":{"${'a'.repeat(64)}":{"addedAt":1,"extra":true}}}`,
])('rebuilds a missing or invalid index: %s', async (invalid) => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const id = await store.putAsset(new Blob(['abc']));
  const input = record('herald', [id]);
  await store.put(input);
  await store.put(input);
  await store.put(record('ledger'));
  await store.close();
  const index = join(folder, '.openstudio/themes.json');
  if (invalid === 'missing') await fs.unlink(index);
  else await fs.writeFile(index, invalid);
  const reopened = await fixture.open(folder);
  const heraldTime = (await fs.lstat(join(folder, 'themes/herald.theme.json'))).mtimeMs;
  const ledgerTime = (await fs.lstat(join(folder, 'themes/ledger.theme.json'))).mtimeMs;
  expect(await reopened.list()).toEqual([
    { meta: { ...input.meta, revision: 1, updatedAt: heraldTime }, body: input.body },
    {
      meta: { ...record('ledger').meta, revision: 1, updatedAt: ledgerTime },
      body: record('ledger').body,
    },
  ]);
  expect(await (await reopened.getAsset(id))?.text()).toBe('abc');
  expect(await reopened.put(input, { expectedRevision: 1 })).toEqual({
    ...input.meta,
    revision: 2,
  });
});

test('reads disk edits with derived names and preserves damaged and newer bodies', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const meta = await store.put(record());
  const path = join(folder, 'themes/herald.theme.json');
  const edited = record('herald', [], 'New name');
  await fs.writeFile(path, edited.body);
  expect(await store.get('herald')).toEqual({
    meta: { ...meta, name: 'New name' },
    body: edited.body,
  });
  for (const [body, status] of [
    ['{broken', 'damaged'],
    ['{"version":2}', 'newer'],
  ]) {
    if (status !== 'damaged' && status !== 'newer') throw new Error('Expected a recovery status.');
    await fs.writeFile(path, body);
    expect(await store.list()).toEqual([{ meta: { ...meta, status }, body }]);
  }
});

test('ignores stray filenames, built-ins and linked theme bodies on reads and rebuild', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const meta = await store.put(record());
  for (const name of ['notes.txt', 'Bad Name.theme.json', 'clarity.theme.json'])
    await fs.writeFile(join(folder, 'themes', name), record().body);
  const outside = join(await fixture.temp(), 'outside.json');
  await fs.writeFile(outside, record('linked').body);
  await fs.symlink(outside, join(folder, 'themes/linked.theme.json'));
  expect(await store.list()).toEqual([{ meta, body: record().body }]);
  expect(await store.get('linked')).toBeNull();
  await store.close();
  await fs.unlink(join(folder, '.openstudio/themes.json'));
  const reopened = await fixture.open(folder);
  const updatedAt = (await fs.lstat(join(folder, 'themes/herald.theme.json'))).mtimeMs;
  expect(await reopened.list()).toEqual([{ meta: { ...meta, updatedAt }, body: record().body }]);
});

test.each(['../x', 'A', '', 'a'.repeat(300)])(
  'refuses unsafe id %s without reading the disk',
  async (id) => {
    const folder = await fixture.temp();
    let opened = false;
    const store = await fixture.open(folder, {
      fs: {
        ...fs,
        readFile: reads(async () => {
          if (opened) throw new Error('Invalid ids must not read files.');
        }),
      },
    });
    opened = true;
    expect(await store.get(id)).toBeNull();
    await expect(store.put(record(id))).rejects.toBeInstanceOf(ThemeFormatError);
    await expect(store.delete(id)).rejects.toEqual(new ThemeNotFoundError(id));
  },
);

test.each(['../x', 'A'.repeat(64), 'a'.repeat(63)])('ignores malformed asset id %s', async (id) => {
  const folder = await fixture.temp();
  let opened = false;
  const store = await fixture.open(folder, {
    fs: {
      ...fs,
      readFile: reads(async () => {
        if (opened) throw new Error('Invalid ids must not read files.');
      }),
    },
  });
  opened = true;
  expect(await store.getAsset(id)).toBeNull();
});

test('refuses exactly the missing indexed and unindexed assets in body order', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const stored = await store.putAsset(new Blob(['stored']));
  const absent = await store.putAsset(new Blob(['absent']));
  await fs.unlink(join(folder, 'themes/assets', `${absent}.woff2`));
  const missing = 'c'.repeat(64);
  const result = store.put(record('herald', [absent, stored, missing]));
  await expect(result).rejects.toEqual(new ThemeAssetMissingError([absent, missing]));
  expect(await store.list()).toEqual([]);
  expect(await (await store.getAsset(stored))?.text()).toBe('stored');
});

test('serializes concurrent revisions so exactly one edit wins', async () => {
  const store = await fixture.open(await fixture.temp());
  await store.put(record());
  const results = await Promise.allSettled([
    store.put(record('herald', [], 'Winner'), { expectedRevision: 1 }),
    store.put(record('herald', [], 'Loser'), { expectedRevision: 1 }),
  ]);
  const meta = { ...record('herald', [], 'Winner').meta, revision: 2 };
  expect(results).toEqual([
    { status: 'fulfilled', value: meta },
    {
      status: 'rejected',
      reason: new StaleThemeError('This theme was changed in another tab.', meta),
    },
  ]);
  const rejected = results[1];
  if (rejected.status !== 'rejected' || !(rejected.reason instanceof StaleThemeError))
    throw new Error('Expected a stale edit.');
  expect(rejected.reason.current).toEqual(meta);
  expect(await store.get('herald')).toEqual({ meta, body: record('herald', [], 'Winner').body });
});

test('writes exact binary bytes through atomicWrite', async () => {
  const folder = await fixture.temp();
  await fixture.open(folder);
  const path = join(folder, 'binary');
  const bytes = new Uint8Array([0, 255, 128, 10, 13]);
  await atomicWrite(folder, path, bytes);
  expect(new Uint8Array(await fs.readFile(path))).toEqual(bytes);
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
});

test('reads unindexed files at revision one and stores exact body text with portable ids', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const input = record('constructor');
  input.body = `\n${input.body}\n  `;
  const meta = await store.put(input);
  expect(meta).toEqual({ ...input.meta, revision: 1 });
  expect(await fs.readFile(join(folder, 'themes/constructor.theme.json'), 'utf8')).toBe(input.body);
  const outside = record('outside');
  await fs.writeFile(join(folder, 'themes/outside.theme.json'), outside.body);
  const updatedAt = (await fs.lstat(join(folder, 'themes/outside.theme.json'))).mtimeMs;
  expect(await store.list()).toEqual([
    { meta, body: input.body },
    { meta: { ...outside.meta, updatedAt, revision: 1 }, body: outside.body },
  ]);
});

test('checks unindexed body revisions before creating or replacing them', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const input = record('outside');
  const path = join(folder, 'themes/outside.theme.json');
  await fs.writeFile(path, input.body);
  const updatedAt = (await fs.lstat(path)).mtimeMs;
  const current = { ...input.meta, revision: 1, updatedAt };
  const creating = store.put(input, { expectedRevision: null });
  await expect(creating).rejects.toEqual(
    new StaleThemeError('This theme was changed in another tab.', current),
  );
  await expect(creating).rejects.toHaveProperty('current', current);
  expect(await store.get('outside')).toEqual({ meta: current, body: input.body });
  const replacement = record('outside', [], 'Replacement');
  const meta = { ...replacement.meta, revision: 2 };
  expect(await store.put(replacement, { expectedRevision: 1 })).toEqual(meta);
  expect(await store.list()).toEqual([{ meta, body: replacement.body }]);
});

test('keeps filename ids and marks a body with another id damaged', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const herald = await store.put(record());
  const ledger = record('ledger');
  const ledgerMeta = await store.put(ledger);
  await fs.writeFile(join(folder, 'themes/herald.theme.json'), ledger.body);
  const damaged: ThemeMeta = { ...herald, name: 'ledger', status: 'damaged' };
  expect(await store.list()).toEqual([
    { meta: damaged, body: ledger.body },
    { meta: ledgerMeta, body: ledger.body },
  ]);
  expect(await store.get('herald')).toEqual({ meta: damaged, body: ledger.body });
});

test('checks the live index revision even if the body was removed outside the store', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const input = record();
  await store.put(input);
  await fs.unlink(join(folder, 'themes/herald.theme.json'));
  const current: ThemeMeta = { ...input.meta, revision: 1, status: 'damaged' };
  const saving = store.put(input, { expectedRevision: null });
  await expect(saving).rejects.toEqual(
    new StaleThemeError('This theme was changed in another tab.', current),
  );
  await expect(saving).rejects.toHaveProperty('current', current);
  expect(await store.put(input, { expectedRevision: 1 })).toEqual({ ...input.meta, revision: 2 });
});

test('a fresh folder opens without a warning and a damaged index warns once', async () => {
  const lines: string[] = [];
  const logger = createLogger('info', { write: (line: string) => lines.push(line) });
  const folder = await fixture.temp();
  const fresh = await fixture.open(folder, { logger });
  await fresh.close();
  expect(lines).toEqual([]);
  await fs.writeFile(join(folder, '.openstudio/themes.json'), '{');
  await fixture.open(folder, { logger });
  expect(lines.map((line) => JSON.parse(line).msg)).toEqual(['rebuilding theme index']);
});
