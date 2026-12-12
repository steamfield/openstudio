/** Drives main.ts itself, retaining real accounts, files, backup routes and listening sockets. */
import { onTestFinished } from 'bun:test';
import { realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { serializeProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { recordFor } from '@openstudio/library/chart-record';
import { createFileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { processHarness } from '../helpers/process';
import { tempFolder } from '../helpers/temp-folder';

export const DAY = 86_400_000;
export const TIME = Date.parse('2026-01-02T03:04:05Z');

async function seedTrash(folder: string, trash: Record<string, number>) {
  const store = await createFileStore(folder, { now: () => TIME, logger: createLogger('silent') });
  try {
    for (const [id, deletedAt] of Object.entries(trash)) {
      const project = chartProject('column', { title: id, rows: 3, refine: 0 });
      await store.put({
        meta: { ...recordFor(project, null, TIME), id },
        body: serializeProject(project),
      });
      await store.delete(id, deletedAt);
    }
  } finally {
    await store.close();
  }
}

/** Starts production with a non-system time. An omitted trash fixture leaves a fresh folder. */
export async function clockServer(trash?: Record<string, number>) {
  const folder = await realpath(tempFolder('openstudio-main-clock-'));
  if (trash) await seedTrash(folder, trash);
  const harness = processHarness();
  onTestFinished(harness.cleanup);
  const running = await harness.startLocal(
    (port) => [
      process.execPath,
      'apps/api/tests/helpers/clock-main.ts',
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
      '--public-url',
      `http://127.0.0.1:${port}`,
    ],
    resolve(import.meta.dirname, '../../../..'),
    {
      ...process.env,
      OPENSTUDIO_ACCOUNTS: '1',
      OPENSTUDIO_SECRET: 'clock-main-secret-at-least-32-characters',
      OPENSTUDIO_TOKEN: '',
      OPENSTUDIO_TEST_TIME: String(TIME),
      OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../fixtures/assets'),
    },
  );
  return {
    ...running,
    folder,
    origin: `http://127.0.0.1:${running.port}`,
    advance: (time: number) => running.child.stdin.write(`${time}\n`),
    trashDirectory: join(folder, '.openstudio/trash'),
  };
}
