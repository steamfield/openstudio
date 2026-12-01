import { describe, expect, it, onTestFinished } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHttpStore } from '@openstudio/library/http-store';
import { describeChartStore } from '@openstudio/library/test/describe-chart-store';
import { createApp } from '../../src/app';
import { createFileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { startServer } from '../../src/server';

describe('HTTP store over the production file-backed app', () => {
  describeChartStore(
    { describe, it, expect },
    async ({ now }) => {
      const folder = await mkdtemp(join(tmpdir(), 'openstudio-http-file-'));
      onTestFinished(() => rm(folder, { recursive: true, force: true }));
      const store = await createFileStore(folder, { now });
      onTestFinished(() => store.close());
      const app = createApp({
        mode: 'local',
        folder,
        token: 'test-token',
        version: 'test-version',
        assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
        store,
        now,
        logger: createLogger('silent'),
      });
      const server = await startServer(app, 0);
      onTestFinished(() => server.close());
      return createHttpStore(`http://127.0.0.1:${server.port}`, {
        fetch,
        token: { currentToken: () => 'test-token', refreshToken: async () => null },
      });
    },
    'derived-meta',
  );
});
