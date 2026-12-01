/** Built-editor deployment boundary: one real local server and folder per test. */
import { createServer } from 'node:http';
import { chmod, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { type BrowserContext, type TestFixture, test as base } from '@playwright/test';
import { type LocalServer, startLocalServer } from '../../apps/web/src/test/local-server-process';

export { expect } from '@playwright/test';

const servers = new Map<string, LocalServer>();

/** Project option override: also reaches specs that import @playwright/test directly. */
export const localBaseURL: TestFixture<string | undefined, {}> = async ({}, use) => {
  const assets = process.env.OPENSTUDIO_TEST_ASSETS;
  if (!assets) throw new Error('The local project did not build its run-owned assets.');
  const entry = process.env.OPENSTUDIO_TEST_SERVER;
  if (!entry) throw new Error('The local project did not build its run-owned server.');
  const local = await startLocalServer(undefined, { assets, entry });
  servers.set(local.origin, local);
  try {
    await use(local.origin);
  } finally {
    servers.delete(local.origin);
    await local.dispose();
  }
};

export const test = base.extend<{
  local: LocalServer;
  foreignOrigin: string;
  otherContext: BrowserContext;
  otherFolder: string;
  blockChartWrites(): Promise<void>;
}>({
  otherFolder: async ({ local }, use) => {
    const folder = await realpath(await mkdtemp(join(tmpdir(), 'openstudio-local-test-')));
    try {
      await use(folder);
    } finally {
      await local.stop();
      await rm(folder, { recursive: true, force: true });
    }
  },
  blockChartWrites: async ({ local }, use) => {
    const charts = join(local.folder, 'charts');
    try {
      await use(() => chmod(charts, 0o500));
    } finally {
      await chmod(charts, 0o700);
    }
  },
  foreignOrigin: async ({}, use) => {
    const server = createServer((_request, response) => {
      response.setHeader('Content-Type', 'text/html');
      response.end('<!doctype html><title>Another origin</title>');
    });
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No foreign origin port.');
      await use(`http://127.0.0.1:${address.port}`);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  },
  otherContext: async ({ browser }, use) => {
    const context = await browser.newContext();
    try {
      await use(context);
    } finally {
      await context.close();
    }
  },
  local: async ({ baseURL }, use) => {
    const local = baseURL && servers.get(baseURL);
    if (!local) throw new Error('The local project did not start its server.');
    await use(local);
  },
});
