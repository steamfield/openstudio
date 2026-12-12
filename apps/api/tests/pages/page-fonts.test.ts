/** Verifies public page fonts through the accounts guard and assembled router. */
import { expect, onTestFinished, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/logging';
import { accountsDeps, setUp } from '../helpers/accounts';

test.each([false, true])('page fonts are public with setup complete: %s', async (configured) => {
  const deps = accountsDeps();
  onTestFinished(() => deps.db.close());
  if (configured) await setUp(deps);
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: '',
    folder: '/charts',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const request = (path: string, method = 'GET') =>
    app.request(`${deps.site.origin}${path}`, {
      method,
      headers: { host: deps.site.host, origin: deps.site.origin },
    });
  for (const file of [
    'SchibstedGrotesk-Variable.woff2',
    'Newsreader-Variable.woff2',
    'IBMPlexMono-Regular.woff2',
  ]) {
    const bytes = readFileSync(
      resolve(import.meta.dirname, '../../../../packages/fonts/files', file),
    );
    const response = await request(`/_pages/fonts/${file}`);
    expect({
      status: response.status,
      type: response.headers.get('content-type'),
      cache: response.headers.get('cache-control'),
      location: response.headers.get('location'),
      bytes: new Uint8Array(await response.arrayBuffer()),
    }).toEqual({
      status: 200,
      type: 'font/woff2',
      cache: 'public, max-age=31536000, immutable',
      location: null,
      bytes: new Uint8Array(bytes),
    });
  }
  for (const file of ['Inter.woff2', '..%2Fsetup-code', '', 'sub/Newsreader-Variable.woff2']) {
    const response = await request(`/_pages/fonts/${file}`);
    expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
      404,
      null,
      '',
    ]);
  }
  for (const [path, method] of [
    ['/_pages/other', 'GET'],
    ['/_pages/fonts/SchibstedGrotesk-Variable.woff2', 'POST'],
  ]) {
    const response = await request(path, method);
    expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
      303,
      configured ? '/sign-in' : '/setup',
      '',
    ]);
  }
});
