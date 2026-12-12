/** Runs the shared theme contract over the authenticated accounts HTTP interface. */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { createHttpThemeStore } from '@openstudio/library/http-theme-store';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { describeThemeStore } from '@openstudio/library/test/describe-theme-store';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import { accountsDeps, type Browser, setUp, signIn } from '../helpers/accounts';

const deps = accountsDeps();
let browser: Browser;
beforeAll(async () => {
  await setUp(deps);
  browser = await signIn(deps, 'ada@example.org');
});
afterAll(() => deps.db.close());

describeThemeStore({ describe, it, expect }, () => {
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    themes: createMemoryThemeStore(),
    store: createMemoryStore(),
    folder: '/charts',
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  return createHttpThemeStore(deps.site.origin, {
    token: { currentToken: () => browser.csrf, refreshToken: async () => null },
    fetch: Object.assign(
      async (url: URL | RequestInfo, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        headers.set('host', deps.site.host);
        headers.set('cookie', browser.cookie);
        return app.request(String(url), { ...init, headers });
      },
      { preconnect: fetch.preconnect },
    ),
  });
});
