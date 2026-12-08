/** Verifies that process startup collects attribution after purging expired trash. */
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { processHarness } from '../helpers/process';
import { fixture } from './fixture';

test('accounts main startup prunes both tables after the startup file purge', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  const assistant = { sendRows: true, transcript: { entries: [] } };
  for (const id of ['expired', 'live', 'recent-trash'])
    await store.put({ ...chartFixture(id), assistant });
  await store.delete('expired', 1);
  await store.delete('recent-trash', Date.now());
  await f.store.close();
  const databasePath = join(f.folder, '.openstudio/server.db');
  await writeFile(databasePath, f.deps.db.serialize());
  const harness = processHarness();
  try {
    const running = await harness.startLocal(
      (port) => [
        'bun',
        'apps/api/src/main.ts',
        'local',
        f.folder,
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
        OPENSTUDIO_SECRET: 'startup-secret-at-least-32-characters',
        OPENSTUDIO_TOKEN: '',
        OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../fixtures/assets'),
      },
    );
    running.child.kill('SIGTERM');
    expect(await running.exited).toBe(0);
    expect(running.output().stderr).toBe('');
    const db = new Database(databasePath, { readonly: true });
    try {
      expect(db.query('SELECT * FROM chart_author ORDER BY chartId').all()).toEqual(
        ['live', 'recent-trash'].map((chartId) => ({
          chartId,
          createdBy: f.ada.id,
          updatedBy: f.ada.id,
          updatedAt: 1000,
        })),
      );
      expect(db.query('SELECT * FROM chart_assistant ORDER BY chartId').all()).toEqual(
        ['live', 'recent-trash'].map((chartId) => ({
          chartId,
          userId: f.ada.id,
          record: JSON.stringify(assistant),
        })),
      );
    } finally {
      db.close();
    }
  } finally {
    await harness.cleanup();
  }
});
