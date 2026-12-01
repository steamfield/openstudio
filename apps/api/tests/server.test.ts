/**
 * Exercises the Bun server over a real socket on an assigned free port. These tests cover
 * health, chart creation and closing the server beyond the in-process HTTP contract.
 */

import { afterEach, expect, it } from 'bun:test';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { type RunningServer, startServer } from '../src/server';
import { testApp } from './helpers/app';

let server: RunningServer | undefined;
afterEach(async () => {
  if (!server) return;
  const port = server.port;
  await server.close();
  server = undefined;
  await expect(fetch(`http://127.0.0.1:${port}/_studio/v1/health`)).rejects.toThrow();
});

it('serves health and a created chart over HTTP', async () => {
  const { app } = testApp({ now: () => 1000 });
  server = await startServer(app, 0);
  const base = `http://127.0.0.1:${server.port}`;
  const health = await fetch(`${base}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([200, { version: 'test-version' }]);
  const created = await fetch(`${base}/_studio/v1/charts/chart-1`, {
    method: 'PUT',
    headers: { 'x-openstudio-token': 'test-token', origin: base, 'If-None-Match': '*' },
    body: chartFixture().body,
  });
  const meta = await created.json();
  expect(created.status).toBe(200);
  const fetched = await fetch(`${base}/_studio/v1/charts/chart-1`, {
    headers: { 'x-openstudio-token': 'test-token' },
  });
  expect([fetched.status, fetched.headers.get('ETag'), await fetched.json()]).toEqual([
    200,
    '"1"',
    { meta, body: chartFixture().body },
  ]);
});

it('close() stops the server', async () => {
  const { app } = testApp();
  server = await startServer(app, 0);
  // afterEach closes the listener and verifies that it refuses further requests.
});
