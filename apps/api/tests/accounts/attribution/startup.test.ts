/** Verifies that process startup collects attribution after purging expired trash. */
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { PASSWORD } from '../../helpers/accounts';
import { processHarness } from '../../helpers/process';
import { fixture } from './fixture';

test('accounts main startup prunes expired rows and ignores attribution on externally reused ids', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  const assistant = { sendRows: true, transcript: { entries: [] } };
  for (const id of ['expired', 'live', 'missing', 'recent-trash'])
    await store.put({ ...chartFixture(id), assistant });
  await store.delete('expired', 1);
  await store.delete('recent-trash', Date.now());
  await store.put({ ...chartFixture('reused'), assistant });
  expect(await store.getAssistant('reused')).toEqual(assistant);
  await f.store.delete('reused', 1);
  await f.store.purge(2);
  f.clock.time = 2000;
  await writeFile(join(f.folder, 'charts/reused.studio.json'), chartFixture('reused').body);
  await f.store.changed('reused.studio.json');
  const reused = await f.rawMeta('reused');
  await f.store.close();
  await unlink(join(f.folder, 'charts/missing.studio.json'));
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
      resolve(import.meta.dirname, '../../../../..'),
      {
        ...process.env,
        OPENSTUDIO_ACCOUNTS: '1',
        OPENSTUDIO_SECRET: 'startup-secret-at-least-32-characters',
        OPENSTUDIO_TOKEN: '',
        OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../../fixtures/assets'),
      },
    );
    const origin = `http://127.0.0.1:${running.port}`;
    const signedIn = await fetch(`${origin}/sign-in`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin },
      body: new URLSearchParams({ email: f.ada.email, password: PASSWORD }),
    });
    expect(signedIn.status).toBe(303);
    const cookie = signedIn.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; ');
    const chart = await fetch(`${origin}/_studio/v1/charts/reused/meta`, { headers: { cookie } });
    expect([chart.status, await chart.json()]).toEqual([200, reused]);
    const privateRecord = await fetch(`${origin}/_studio/v1/charts/reused/assistant`, {
      headers: { cookie },
    });
    expect([privateRecord.status, await privateRecord.json()]).toEqual([200, null]);
    await writeFile(join(f.folder, 'charts/missing.studio.json'), chartFixture('missing').body);
    const returned = await fetch(`${origin}/_studio/v1/charts/missing/assistant`, {
      headers: { cookie },
    });
    expect([returned.status, await returned.json()]).toEqual([200, assistant]);
    running.child.kill('SIGTERM');
    expect(await running.exited).toBe(0);
    expect(running.output().stderr).toBe('');
    const db = new Database(databasePath, { readonly: true });
    try {
      expect(db.query('SELECT * FROM chart_author ORDER BY chartId').all()).toEqual(
        ['live', 'missing', 'recent-trash'].map((chartId) => ({
          chartId,
          createdBy: f.ada.id,
          updatedBy: f.ada.id,
          updatedAt: 1000,
          createdAt: 1000,
        })),
      );
      expect(db.query('SELECT * FROM chart_assistant ORDER BY chartId').all()).toEqual(
        ['live', 'missing', 'recent-trash'].map((chartId) => ({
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
