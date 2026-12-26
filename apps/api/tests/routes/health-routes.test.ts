/** Checks who the health route tells about the served folder, and that accounts mode never does. */
import { expect, onTestFinished, test } from 'bun:test';
import { resolve } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import { accountsDeps } from '../helpers/accounts';

const identity = { folder: '/srv/charts', build: 'a1b2c3' };
const site = {
  origin: 'https://charts.example.org',
  host: 'charts.example.org',
  secure: true,
  trustProxy: true,
};
const base = {
  folder: identity.folder,
  identity,
  assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
  store: createMemoryStore(),
  logger: createLogger('silent'),
  version: '1.2.3',
  token: 'valid',
};

async function health(app: ReturnType<typeof createApp>, host: string) {
  const response = await app.request('/_studio/v1/health', { headers: { host } });
  return [response.status, await response.json()];
}

const FOUND = [200, { version: '1.2.3', ...identity }];
const VERSION_ONLY = [200, { version: '1.2.3' }];

test.each([
  ['local mode', {}],
  ['shared-token mode', { requireEditorToken: true }],
])('%s names its folder and build without credentials', async (_label, options) => {
  const app = createApp({ ...base, ...options, mode: 'local' });
  expect(await health(app, '127.0.0.1:6170')).toEqual(FOUND);
});

test('a public site never names its folder, since a proxy can make a visitor look local', async () => {
  const app = createApp({ ...base, mode: 'local', site });
  expect([
    await health(app, '127.0.0.1:6170'),
    await health(app, site.host),
    await health(app, '10.0.0.1:6170'),
    await health(app, '127.0.0.1.example.org'),
  ]).toEqual([VERSION_ONLY, VERSION_ONLY, VERSION_ONLY, VERSION_ONLY]);
});

test('accounts mode answers with its version alone, to a loopback request too', async () => {
  const accounts = accountsDeps();
  onTestFinished(() => accounts.db.close());
  const app = createApp({ ...base, mode: 'accounts', accounts, site: accounts.site });
  expect(await health(app, '127.0.0.1:6170')).toEqual(VERSION_ONLY);
});
