/**
 * The faked network for Node test projects (Vitest's `environment: 'node'`). Every project that
 * runs this file's `wireNodeNetwork` in its setup file shares one rule set: requests to loopback
 * hosts (servers the test itself started) reach the real network, a request to any other host
 * needs a handler, and handlers a test adds with `network.use(...)` are dropped after it.
 */
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { unhandledGuard } from './unhandled';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** Intercepts `fetch` in this Node test worker. Add handlers per test with `network.use(...)`. */
export const network = setupServer();

const unhandled = unhandledGuard((url) => LOOPBACK_HOSTS.has(url.hostname));

/** Starts the network before the file's tests, resets and checks it after each, and closes it. */
export function wireNodeNetwork(): void {
  beforeAll(() => {
    network.listen({ onUnhandledFrame: unhandled.onUnhandledFrame });
  });
  afterEach(() => {
    network.resetHandlers();
    unhandled.assertAllHandled();
  });
  afterAll(() => {
    network.close();
  });
}
