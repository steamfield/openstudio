/** Built-editor deployment boundary: one real local server and folder per test. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test as base } from '@playwright/test';
import { type LocalServer, startLocalServer } from '../../apps/web/src/test/local-server-process';

export { expect } from '@playwright/test';

export const test = base.extend<{ local: LocalServer }, { localAssets: void }>({
  localAssets: [async ({}, use) => {
    await promisify(execFile)('bun', ['run', 'build']);
    await use();
  }, { scope: 'worker' }],
  local: async ({ localAssets }, use) => {
    void localAssets;
    const local = await startLocalServer();
    try {
      await use(local);
    } finally {
      await local.dispose();
    }
  },
  baseURL: async ({ local }, use) => {
    await use(local.origin);
  },
});
