/** Verifies assistant sidecars on real disk, including corrupt files and failed atomic replacement. */

import { expect, it, onTestFinished } from 'bun:test';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { reads } from '../../tests/file-store/fs-seam';
import { createFileStore, type FileStoreFs } from './file-store';

const assistant: AssistantRecord = {
  sendRows: true,
  transcript: { entries: [{ role: 'you', id: 'request', text: 'Private conversation' }] },
};

async function fixture(io?: FileStoreFs) {
  const folder = await fs.mkdtemp(join(tmpdir(), 'studio-assistant-'));
  onTestFinished(() => fs.rm(folder, { recursive: true, force: true }));
  const store = await createFileStore(folder, { now: () => 1000, fs: io });
  onTestFinished(() => store.close());
  const meta = await store.put({ ...chartFixture(), assistant });
  return { folder, store, meta, path: join(folder, '.openstudio/assistant/chart-1.json') };
}

it('keeps private state outside the chart and index and reads it after reopening the folder', async () => {
  const { folder, store, meta, path } = await fixture();
  const record = await store.get(meta.id);
  if (!record) throw new Error('Expected a stored chart.');
  expect(JSON.parse(await fs.readFile(path, 'utf8'))).toEqual(assistant);
  expect(JSON.parse(await fs.readFile(join(folder, 'charts/chart-1.studio.json'), 'utf8'))).toEqual(
    JSON.parse(chartFixture().body),
  );
  const index = JSON.parse(await fs.readFile(join(folder, '.openstudio/library.json'), 'utf8'));
  expect(index.charts[meta.id].meta).toEqual(
    Object.fromEntries(Object.entries(meta).filter(([key]) => key !== 'thumbnail')),
  );
  expect(Object.keys(index.charts[meta.id]).sort()).toEqual([
    'ino',
    'meta',
    'mtimeMs',
    'sha256',
    'size',
  ]);
  await store.close();
  const reopened = await createFileStore(folder, { now: () => 2000 });
  onTestFinished(() => reopened.close());
  expect(await reopened.get(meta.id)).toEqual(record);
});

it.each([
  '{',
  '{"sendRows":"yes","transcript":{"entries":[]}}',
])('reads a malformed assistant sidecar as absent and lists metadata without reading it: %s', async (contents) => {
  const { store, meta, path } = await fixture();
  await fs.writeFile(path, contents);
  const record = await store.get(meta.id);
  if (!record) throw new Error('Expected a stored chart.');
  const { body } = record;
  expect(await store.get(meta.id)).toEqual({ meta, body });
  expect(await store.list()).toEqual([meta]);
  expect(await store.getMeta(meta.id)).toEqual(meta);
});

it('lists and reads metadata without opening an assistant sidecar', async () => {
  let refuseReads = false;
  const io: FileStoreFs = {
    ...fs,
    readFile: reads(async (path) => {
      if (refuseReads && path.includes('.openstudio/assistant/'))
        throw new Error('Assistant read refused');
    }),
  };
  const { store, meta } = await fixture(io);
  refuseReads = true;
  expect(await store.list()).toEqual([meta]);
  expect(await store.getMeta(meta.id)).toEqual(meta);
  await expect(store.get(meta.id)).rejects.toThrow('Assistant read refused');
});

it('retains the previous assistant state if an atomic sidecar replacement fails', async () => {
  let failRename = false;
  const io: FileStoreFs = {
    ...fs,
    async rename(from, to) {
      if (failRename && String(to).includes('.openstudio/assistant/'))
        throw Object.assign(new Error('Disk unavailable'), { code: 'EIO' });
      await fs.rename(from, to);
    },
  };
  const { store, meta, folder } = await fixture(io);
  const original = await store.get(meta.id);
  failRename = true;
  await expect(
    store.putAssistant(meta.id, { sendRows: false, transcript: { entries: [] } }),
  ).rejects.toMatchObject({ message: 'Disk unavailable', code: 'EIO' });
  expect(await store.get(meta.id)).toEqual(original);
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
});

it.each([
  'purged',
  'removed outside',
])('removes the assistant sidecar when its chart is %s', async (ending) => {
  const { store, meta, folder, path } = await fixture();
  expect(JSON.parse(await fs.readFile(path, 'utf8'))).toEqual(assistant);
  if (ending === 'purged') {
    await store.delete(meta.id, 1);
    await store.purge(2);
  } else {
    await fs.unlink(join(folder, 'charts/chart-1.studio.json'));
    await store.changed('chart-1.studio.json');
  }
  expect(await store.get(meta.id)).toBeNull();
  await expect(fs.readFile(path, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
});
