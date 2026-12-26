/** Checks the token, query and mode boundaries of the live folder resource. */

import { expect, onTestFinished, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../src/app';
import { createFolderSettings } from '../../src/folder-settings/watch';
import { createLogger } from '../../src/logging';
import { accountsDeps, setUp, signIn } from '../helpers/accounts';
import { tempFolder } from '../helpers/temp-folder';

const path = '/_studio/v1/folder-settings';
const headers = { host: '127.0.0.1', 'x-openstudio-token': 'valid', 'x-request-id': 'settings' };
const settings = { width: 644, theme: 'editorial.theme.json' };

async function options() {
  const folder = tempFolder('studio-settings-route-');
  await writeFile(join(folder, 'openstudio.json'), JSON.stringify(settings));
  const folderSettings = await createFolderSettings(folder, {
    onError: (error) => {
      throw error;
    },
  });
  onTestFinished(() => folderSettings.close());
  return {
    folder,
    folderSettings,
    assets: { dir: folder },
    store: createMemoryStore(),
    logger: createLogger('silent'),
    version: '1',
    token: 'valid',
  };
}

test('shared-token clients can read the current settings and their problem', async () => {
  const app = createApp({ ...(await options()), mode: 'local', requireEditorToken: true });
  const response = await app.request(path, { headers });
  expect([response.status, response.headers.get('cache-control'), await response.json()]).toEqual([
    200,
    'no-store',
    {
      settings,
      theme: null,
      problem:
        "openstudio.json: editorial.theme.json isn't there. New charts use the default theme.",
    },
  ]);
  const doc = await (
    await app.request('/openapi.json', {
      headers: { ...headers, cookie: 'openstudio_token_80=valid' },
    })
  ).json();
  const responses = doc.paths[path].get.responses;
  expect([Object.keys(responses), responses[200].content['application/json'].schema]).toEqual([
    ['200', '400', '403', '421'],
    { $ref: '#/components/schemas/FolderSettingsState' },
  ]);
});

test('folder settings refuse query keys', async () => {
  const app = createApp({ ...(await options()), mode: 'local' });
  const response = await app.request(`${path}?extra=1`, { headers });
  expect([response.status, await response.json()]).toEqual([
    400,
    {
      error: {
        code: 'bad_request',
        message: 'Invalid request.',
        requestId: 'settings',
        issues: [{ path: 'query', message: 'Unrecognized key: "extra"' }],
      },
    },
  ]);
});

test.each([
  [403, { host: '127.0.0.1' }],
  [421, { ...headers, host: 'outside.example' }],
] as const)(
  'folder settings enforce the server guard with status %d',
  async (status, requestHeaders) => {
    const app = createApp({ ...(await options()), mode: 'local' });
    const response = await app.request(path, { headers: requestHeaders });
    expect([response.status, await response.text()]).toEqual([status, '']);
  },
);

test('a signed-in member sees the same 404 for folder settings as for an unknown route', async () => {
  const accounts = accountsDeps();
  onTestFinished(() => accounts.db.close());
  const { email } = await setUp(accounts);
  const { cookie } = await signIn(accounts, email);
  const app = createApp({ ...(await options()), mode: 'accounts', accounts, site: accounts.site });
  const response = await app.request(path, {
    headers: { host: accounts.site.host, cookie, 'x-request-id': 'member' },
  });
  expect([response.status, await response.json()]).toEqual([
    404,
    {
      error: {
        code: 'not_found',
        message: 'Resource not found.',
        requestId: 'member',
      },
    },
  ]);
});
