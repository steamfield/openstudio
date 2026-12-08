/** Runs the shared theme contract over the production accounts-mode file-backed HTTP app. */
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHttpThemeStore } from '@openstudio/library/http-theme-store';
import { describeThemeStore } from '@openstudio/library/test/describe-theme-store';
import { defaultThemeId, setDefaultThemeId } from '../../src/accounts/workspace-settings';
import { createApp } from '../../src/app';
import { createFileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { startServer } from '../../src/server';
import { createFileThemeStore } from '../../src/theme-store/file-theme-store';
import { accountsDeps, type Browser, setUp, signIn } from '../helpers/accounts';

const deps = accountsDeps();
let browser: Browser;
beforeAll(async () => {
  await setUp(deps);
  browser = await signIn(deps, 'ada@example.org');
});
afterAll(() => deps.db.close());

describeThemeStore({ describe, it, expect }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-http-themes-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const store = await createFileStore(folder, { now: Date.now });
  onTestFinished(() => store.close());
  const themes = await createFileThemeStore(folder, {
    now: Date.now,
    defaults: { get: () => defaultThemeId(deps.db), set: (id) => setDefaultThemeId(deps.db, id) },
  });
  onTestFinished(() => themes.close());
  await themes.setDefaultId(null);
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    themes,
    store,
    folder,
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const server = await startServer(app, 0);
  onTestFinished(() => server.close());
  return createHttpThemeStore(deps.site.origin, {
    token: { currentToken: () => browser.csrf, refreshToken: async () => null },
    fetch: Object.assign(
      async (url: URL | RequestInfo, init?: RequestInit) => {
        const target = new URL(String(url));
        target.protocol = 'http:';
        target.host = `127.0.0.1:${server.port}`;
        const headers = new Headers(init?.headers);
        headers.set('host', deps.site.host);
        headers.set('cookie', browser.cookie);
        return fetch(target, { ...init, headers });
      },
      { preconnect: fetch.preconnect },
    ),
  });
});
