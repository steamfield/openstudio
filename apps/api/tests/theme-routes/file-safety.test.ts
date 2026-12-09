/** Exercises filesystem safety and crash recovery through accounts-mode theme routes. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import { accountsDeps, type Browser, setUp, signIn } from '../helpers/accounts';
import { folders, record } from '../theme-store/fixtures';

const fixture = folders();
const deps = accountsDeps();
let browser: Browser;
beforeAll(async () => {
  await setUp(deps);
  browser = await signIn(deps, 'ada@example.org');
});
afterAll(() => deps.db.close());

/** Sends authenticated requests to a real file-backed theme app. */
function requests(themes: ThemeStore, folder: string) {
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    themes,
    store: createMemoryStore(),
    folder,
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  return (path: string, init: RequestInit = {}) =>
    app.request(`${deps.site.origin}/_studio/v1${path}`, {
      ...init,
      headers: {
        host: deps.site.host,
        origin: deps.site.origin,
        cookie: browser.cookie,
        'x-openstudio-token': browser.csrf,
        'x-request-id': 'file-safety',
        ...Object.fromEntries(new Headers(init.headers)),
      },
    });
}

test('asset GET returns 404 for a symlinked upload', async () => {
  const folder = await fixture.temp();
  const store = await fixture.open(folder);
  const id = await store.putAsset(new Blob(['abc']));
  const path = join(folder, 'themes/assets', `${id}.woff2`);
  const outside = join(await fixture.temp(), 'secret');
  await fs.writeFile(outside, 'private data');
  await fs.unlink(path);
  await fs.symlink(outside, path);
  const response = await requests(store, folder)(`/theme-assets/${id}`);
  expect([response.status, await response.json()]).toEqual([
    404,
    {
      error: {
        code: 'theme_asset_missing',
        message: 'This theme uses a font file that is no longer stored. Upload the font again.',
        assetIds: [id],
        requestId: 'file-safety',
      },
    },
  ]);
});

test('a failed body rename preserves the revision floor across reopen and refuses stale HTTP writes', async () => {
  const folder = await fixture.temp();
  const failure = new Error('body rename failed');
  let fail = false;
  const store = await fixture.open(folder, {
    now: () => 200,
    fs: {
      ...fs,
      rename: async (source, target) => {
        if (fail && String(target) === join(folder, 'themes/herald.theme.json')) throw failure;
        return fs.rename(source, target);
      },
    },
  });
  const input = record();
  await store.put(input);
  const replacement = record('herald', [], 'Replacement');
  replacement.meta.updatedAt = 200;
  fail = true;
  await expect(store.put(replacement, { expectedRevision: 1 })).rejects.toEqual(failure);
  await store.close();
  const reopened = await fixture.open(folder);
  const current = { ...input.meta, revision: 2, updatedAt: 200 };
  expect(JSON.parse(await fs.readFile(join(folder, '.openstudio/themes.json'), 'utf8'))).toEqual({
    version: 1,
    themes: { herald: { revision: 2, updatedAt: 200, storedAt: 200 } },
    assets: {},
  });
  const request = requests(reopened, folder);
  const stale = await request('/themes/herald', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'if-match': '"1"' },
    body: JSON.stringify({ body: replacement.body, updatedAt: 200 }),
  });
  expect([stale.status, await stale.json()]).toEqual([
    412,
    {
      error: {
        code: 'stale_theme',
        message: 'This theme was changed in another tab.',
        current,
        requestId: 'file-safety',
      },
    },
  ]);
  expect(await reopened.get('herald')).toEqual({ meta: current, body: input.body });
  expect(await fs.readFile(join(folder, 'themes/herald.theme.json'), 'utf8')).toBe(input.body);
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
});
