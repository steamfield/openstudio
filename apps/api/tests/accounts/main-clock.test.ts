/** Pins the clock through production startup, recurring maintenance and live backups. */
import { expect, onTestFinished, test } from 'bun:test';
import { readdir, readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { readManifest } from '../../src/backup-format';
import { MIGRATIONS } from '../../src/db/migrations';
import { readIndex } from '../../src/file-store/index-file';
import { processHarness } from '../helpers/process';
import { until } from '../helpers/until';
import { clockServer, DAY, TIME } from './accounts-clock.test-support';

test('main stamps the first sample with the accounts clock before bootstrap', async () => {
  const server = await clockServer();
  const index = await readIndex(server.folder);
  const samples = Object.values(index?.charts ?? {}).map(
    ({ meta: { title, createdAt, updatedAt } }) => ({ title, createdAt, updatedAt }),
  );
  expect(samples).toEqual([
    { title: 'Amazon pulls away from its peers', createdAt: TIME, updatedAt: TIME },
  ]);
});

test('an offline backup uses the command clock for its directory and manifest', async () => {
  const harness = processHarness();
  onTestFinished(harness.cleanup);
  const folder = await realpath(await harness.temp());
  const path = join(folder, 'backups', '2026-01-02T03-04-05Z');
  const result = await harness.command(
    [process.execPath, 'apps/api/tests/helpers/clock-main.ts', 'backup', folder],
    resolve(import.meta.dirname, '../../../..'),
    {
      ...process.env,
      OPENSTUDIO_TEST_TIME: String(TIME),
      OPENSTUDIO_BACKUP_DIR: join(folder, 'backups'),
    },
  );
  expect(result).toEqual({
    status: 0,
    stdout: `Backed up 0 charts to ${path}\nRestore it with: openstudio restore ${path} <empty folder>\n`,
    stderr: '',
  });
  expect(await readManifest(path)).toEqual({
    format: 1,
    app: APP_VERSION,
    schema: null,
    createdAt: TIME,
    charts: 0,
    deleted: 0,
    files: 0,
    bytes: 0,
  });
});

test('main startup purges only trash older than thirty days on the accounts clock', async () => {
  const server = await clockServer({ expired: TIME - 30 * DAY - 1, retained: TIME - 30 * DAY + 1 });
  expect(await readdir(server.trashDirectory)).toEqual(['retained.studio.json']);
});

test('main recurring purge advances with the accounts clock and keeps the retention boundary', async () => {
  const server = await clockServer({ expired: TIME - 29 * DAY - 1, retained: TIME - 29 * DAY + 1 });
  expect((await readdir(server.trashDirectory)).sort()).toEqual([
    'expired.studio.json',
    'retained.studio.json',
  ]);
  server.advance(TIME + DAY);
  await until(
    'the daily purge to remove expired trash',
    async () => !(await readdir(server.trashDirectory)).includes('expired.studio.json'),
  );
  expect(await readdir(server.trashDirectory)).toEqual(['retained.studio.json']);
});

test('main live backup names and stamps the snapshot with the accounts clock', async () => {
  const server = await clockServer({});
  const code = await readFile(join(server.folder, '.openstudio/setup-code'), 'utf8');
  const setup = await fetch(`${server.origin}/setup`, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin: server.origin },
    body: new URLSearchParams({
      code: code.trim(),
      name: 'Ada',
      email: 'ada@example.org',
      password: 'twelve words are enough',
      workspace: 'Metro Desk',
    }),
  });
  expect([setup.status, setup.headers.get('location')]).toEqual([303, '/']);
  const key = JSON.parse(await readFile(join(server.folder, '.openstudio/backup-key'), 'utf8'));
  const response = await fetch(`${server.origin}/_studio/v1/backups`, {
    method: 'POST',
    headers: { origin: server.origin, authorization: `Bearer ${key.key}` },
  });
  const name = `${new Date(TIME).toISOString().slice(0, 19).replaceAll(':', '-')}Z`;
  expect({ status: response.status, body: await response.json() }).toEqual({
    status: 201,
    body: {
      format: 1,
      app: APP_VERSION,
      schema: MIGRATIONS.length,
      createdAt: TIME,
      charts: 0,
      deleted: 0,
      files: expect.any(Number),
      bytes: expect.any(Number),
      name,
      path: join(server.folder, 'backups', name),
    },
  });
});
