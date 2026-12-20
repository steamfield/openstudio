/** The last committed edition survives interrupted file writes, restarts and budget failures. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PublishedFile } from '@openstudio/core/published-folder';
import { PublishRefusedError } from '@openstudio/library/publishing';
import { diskPublications } from '../../src/file-store/publications';
import { createLogger } from '../../src/logging';
import { commitFiles, recoverFiles, stageFiles } from '../../src/publish/journal';
import { accountsDeps } from '../helpers/accounts';

const key = 'c/123456789A/index.html';
const stable: PublishedFile = { key, contents: 'old', cache: 'stable', contentType: 'text/html' };
const version: PublishedFile = {
  ...stable,
  key: 'c/123456789A/v/2/index.html',
  contents: 'new',
  cache: 'version',
};
const replacement = { ...stable, contents: 'new' };
const shared: PublishedFile = {
  ...stable,
  cache: 'shared',
  key: 'runtime/1234/a.js',
  contentType: 'text/javascript',
};
const limits = { bytes: 100, writes: 100, daily: 2 };
let deps: ReturnType<typeof accountsDeps>;
let folder: string;
const now = Date.UTC(2026, 10, 30);
beforeEach(async () => {
  deps = accountsDeps();
  folder = await mkdtemp(join(tmpdir(), 'studio-records-'));
  await mkdir(join(folder, '.openstudio/tmp'), { recursive: true });
});
afterEach(async () => {
  deps.db.close();
  await rm(folder, { recursive: true, force: true });
});
function objects() {
  const { db } = deps;
  return { db, storage: diskPublications(folder), now, limits };
}
async function save(files: PublishedFile[], remove: string[] = []) {
  const deps = objects();
  const accepted = await stageFiles(deps, files, 'ada');
  for (const file of accepted) await deps.storage.put(file);
  commitFiles(deps, accepted, { remove, record: () => {}, member: 'ada' });
  await recoverFiles(deps);
  return accepted.map((file) => file.key);
}
test('reopening after an interruption puts the previous page back and removes the partial version', async () => {
  await save([stable, shared]);
  const transaction = objects();
  const files = await stageFiles(transaction, [replacement, version, shared], 'ada');
  expect(files.map((file) => file.key)).toEqual([version.key, key]);
  for (const file of files) await transaction.storage.put(file);
  await recoverFiles(objects());
  const disk = objects().storage;
  expect(new TextDecoder().decode((await disk.read(key)) ?? undefined)).toBe('old');
  expect(await disk.read(version.key)).toBeNull();
  expect(await disk.read(shared.key)).toEqual(new TextEncoder().encode('old'));
  expect(await save([shared, version, replacement])).toEqual([version.key, key]);
});
test('quota, total stored bytes and reserved monthly writes stop a new edition before upload', async () => {
  await save([stable]);
  const state = objects();
  await expect(
    stageFiles({ ...state, limits: { ...limits, bytes: 5 } }, [version], 'ada'),
  ).rejects.toMatchObject({ reason: 'publish_storage' });
  await expect(
    stageFiles({ ...state, limits: { ...limits, writes: 1 } }, [version], 'ada'),
  ).rejects.toMatchObject({ reason: 'publish_writes' });
  await save([version]);
  await expect(stageFiles(state, [replacement], 'ada')).rejects.toBeInstanceOf(PublishRefusedError);
  expect(
    await stageFiles(
      { ...state, now: now + 86400000, limits: { daily: 1, bytes: 6, writes: 2 } },
      [replacement],
      'ada',
    ),
  ).toEqual([replacement]);
});
test('pending cleanup remains retryable until deletion and purge complete', async () => {
  await save([stable, version]);
  const state = objects();
  const files = await stageFiles(state, [replacement], null);
  await state.storage.put(replacement);
  state.storage.purge = async () => {};
  commitFiles(state, files, { remove: [version.key], record: () => {}, purge: [key, version.key] });
  const purged: string[][] = [];
  state.storage.purge = async (keys) => {
    purged.push(keys);
    throw new Error('offline');
  };
  await expect(recoverFiles(state)).rejects.toThrow('offline');
  expect(await state.storage.read(version.key)).toBeNull();
  state.storage.purge = async (keys) => {
    purged.push(keys);
  };
  await recoverFiles(state);
  await recoverFiles(state);
  expect(purged).toEqual([
    [key, version.key],
    [key, version.key],
  ]);
  expect(await state.storage.read(key)).toEqual(new TextEncoder().encode('new'));
});

test('startup cannot accept traffic with an interrupted page while rollback fails', async () => {
  await save([stable]);
  const state = objects();
  await stageFiles(state, [replacement], null);
  await state.storage.put(replacement);
  state.storage.put = async () => {
    throw new Error('storage offline');
  };
  await expect(recoverFiles(state, createLogger('error'))).rejects.toThrow('storage offline');
  const next = objects();
  await recoverFiles(next, createLogger('error'));
  expect(await next.storage.read(key)).toEqual(new TextEncoder().encode('old'));
});
