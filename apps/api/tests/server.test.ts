/**
 * Exercises the Bun server over a real socket on an assigned free port. These tests cover
 * health, note creation and closing the server beyond the in-process HTTP contract.
 */

import { afterEach, expect, it } from 'bun:test';
import { type RunningServer, startServer } from '../src/server';
import { jsonBody, testApp } from './helpers/app';

let server: RunningServer | undefined;
afterEach(async () => {
  if (!server) return;
  const port = server.port;
  await server.close();
  server = undefined;
  await expect(fetch(`http://127.0.0.1:${port}/_studio/v1/health`)).rejects.toThrow();
});

it('serves health and a created note over HTTP', async () => {
  const { app } = testApp();
  server = await startServer(app, 0);
  const base = `http://127.0.0.1:${server.port}`;

  const health = await fetch(`${base}/_studio/v1/health`);
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({ version: 'test-version' });

  const created = await fetch(`${base}/v1/notes`, jsonBody({ title: 'Over the wire' }));
  expect(created.status).toBe(201);
  const location = created.headers.get('location');
  expect(location).toMatch(/^\/v1\/notes\//);

  const fetched = await fetch(`${base}${location}`);
  expect(await fetched.json()).toMatchObject({ title: 'Over the wire' });
});

it('close() stops the server', async () => {
  const { app } = testApp();
  server = await startServer(app, 0);
  // afterEach closes the listener and verifies that it refuses further requests.
});
