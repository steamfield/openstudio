/** Verifies real disk reporting, warning boundaries and the System response schema. */
import { expect, test } from 'bun:test';
import { statfs } from 'node:fs/promises';
import { SystemStatus } from '../../src/schemas/system';
import { readDiskSpace, storageWarning } from '../../src/system';

test('disk reporting uses available blocks and returns null when the path cannot be read', async () => {
  // Other processes write to this disk, so free space can move between system calls. Read it
  // until free space holds still across one readDiskSpace call, then compare exactly.
  const reading = await stableReading(import.meta.dirname);
  expect(reading.space).toEqual({
    totalBytes: reading.stats.blocks * reading.stats.bsize,
    freeBytes: reading.stats.bavail * reading.stats.bsize,
  });
  expect(await readDiskSpace(`${import.meta.dirname}/missing-disk-path`)).toBeNull();
});

/** A readDiskSpace result taken while statfs reported the same free blocks before and after. */
async function stableReading(path: string) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const stats = await statfs(path);
    const space = await readDiskSpace(path);
    const after = await statfs(path);
    if (stats.bavail === after.bavail && stats.blocks === after.blocks) return { stats, space };
  }
  throw new Error(`Free space on ${path} changed across every one of 50 readings.`);
}

test('disk warning begins at ninety percent and handles unavailable or zero-capacity disks', () => {
  expect([
    storageWarning({ totalBytes: 1000, freeBytes: 101 }),
    storageWarning({ totalBytes: 1000, freeBytes: 100 }),
    storageWarning({ totalBytes: 1000, freeBytes: 99 }),
    storageWarning({ totalBytes: 1000, freeBytes: 1000 }),
    storageWarning({ totalBytes: 0, freeBytes: 0 }),
    storageWarning(null),
  ]).toEqual([null, 'low', 'low', null, null, null]);
});

test('System schema preserves the whole status with nullable disk and backup facts', () => {
  const value: SystemStatus = {
    version: '0.1.0',
    url: { configured: 'https://studio.example.org', current: 'http://127.0.0.1:6170' },
    storage: { folder: '/data', usedBytes: 42, disk: null, warning: null },
    backups: { directory: '/data/backups', command: 'openstudio backup /data', last: null },
    database: { schema: 1, bytes: 4096 },
    process: { startedAt: 1000, rssBytes: 52428800 },
  };
  expect(SystemStatus.parse(value)).toEqual(value);
  const populated: SystemStatus = {
    ...value,
    storage: { ...value.storage, disk: { totalBytes: 1000, freeBytes: 100 }, warning: 'low' },
    backups: {
      ...value.backups,
      last: {
        format: 1,
        app: '0.1.0',
        schema: 1,
        createdAt: 1000,
        charts: 2,
        deleted: 1,
        files: 5,
        bytes: 2048,
        name: '2026-12-08T14-03-22Z',
        path: '/data/backups/2026-12-08T14-03-22Z',
      },
    },
  };
  expect(SystemStatus.parse(populated)).toEqual(populated);
  for (const invalid of [
    { ...value, extra: true },
    { ...value, process: { startedAt: '1000', rssBytes: 42 } },
    { ...value, storage: { ...value.storage, warning: 'high' } },
    { ...value, backups: { ...value.backups, last: {} } },
  ])
    expect(SystemStatus.safeParse(invalid).success).toBe(false);
});
