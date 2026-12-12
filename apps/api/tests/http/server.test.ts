/**
 * Exercises the Bun server over a real socket on an assigned free port: it answers health, and
 * closing it stops it. Chart routes are covered in-process by the HTTP contract tests.
 */

import { afterEach, expect, it } from 'bun:test';
import { type RunningServer, startServer } from '../../src/server';
import { testApp } from '../helpers/app';

let server: RunningServer | undefined;
afterEach(async () => {
  if (!server) return;
  const port = server.port;
  await server.close();
  server = undefined;
  await expect(fetch(`http://127.0.0.1:${port}/_studio/v1/health`)).rejects.toThrow();
});

it('serves health over a real socket', async () => {
  const { app } = testApp();
  server = await startServer(app, 0);
  const health = await fetch(`http://127.0.0.1:${server.port}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([200, { version: 'test-version' }]);
  // afterEach closes the listener and checks that it refuses further requests.
});
