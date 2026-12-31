/** Verifies assistant sidecars on real disk, including corrupt files and failed atomic replacement. */

import { expect, it, onTestFinished } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createFileStore, type FileStoreFs } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { testApp } from '../helpers/app';
import { tempFolder } from '../helpers/temp-folder';
import { reads } from './fs-seam';

const assistant: AssistantRecord = {
  sendRows: true,
  transcript: { entries: [{ role: 'you', id: 'request', text: 'Private conversation' }] },
};

async function fixture(io?: FileStoreFs) {
  const warnings: unknown[] = [];
  const logger = createLogger('warn', { write: (line: string) => warnings.push(JSON.parse(line)) });
  const folder = tempFolder('studio-assistant-');
  const store = await createFileStore(folder, { now: () => 1000, fs: io, logger });
  onTestFinished(() => store.close());
  const meta = await store.put({ ...chartFixture(), assistant });
  return {
    warnings,
    folder,
    store,
    meta,
    path: join(folder, '.openstudio/assistant/chart-1.json'),
  };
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

it.each(['{', '{"sendRows":"yes","transcript":{"entries":[]}}'])(
  'opens a chart with a malformed assistant sidecar, says it is unreadable and lists metadata without reading it: %s',
  async (contents) => {
    const { store, meta, path, warnings } = await fixture();
    await fs.writeFile(path, contents);
    const record = await store.get(meta.id);
    if (!record) throw new Error('Expected a stored chart.');
    const { body } = record;
    // The author is told, so a lost conversation never looks like one that was never had.
    expect(record).toEqual({ meta, body, assistantUnreadable: true });
    expect(warnings).toEqual([
      {
        level: 'warn',
        time: expect.any(String),
        msg: 'Could not read the chart assistant record.',
        id: meta.id,
        errorClass: contents === '{' ? 'SyntaxError' : 'AssistantRecordError',
      },
    ]);
    expect(await store.list()).toEqual([meta]);
    expect(await store.getMeta(meta.id)).toEqual(meta);
  },
);

it('lists and reads metadata without opening an assistant sidecar', async () => {
  let refuseReads = false;
  const io: FileStoreFs = {
    ...fs,
    readFile: reads(async (path) => {
      if (refuseReads && path.includes('.openstudio/assistant/'))
        throw new Error('Assistant read refused');
    }),
  };
  const { store, meta, warnings } = await fixture(io);
  refuseReads = true;
  expect(await store.list()).toEqual([meta]);
  expect(await store.getMeta(meta.id)).toEqual(meta);
  expect(warnings).toEqual([]);
  expect(await store.get(meta.id)).toEqual({
    meta,
    body: JSON.stringify(JSON.parse(chartFixture().body), null, 2),
    assistantUnreadable: true,
  });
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

it.each(['purged', 'removed outside'])(
  'checks the assistant sidecar when its chart is %s',
  async (ending) => {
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
    if (ending === 'purged')
      await expect(fs.readFile(path, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
    else expect(JSON.parse(await fs.readFile(path, 'utf8'))).toEqual(assistant);
  },
);

it('leaves the entire chart unchanged when its assistant sidecar fails during put', async () => {
  let failRename = false;
  const io: FileStoreFs = {
    ...fs,
    async rename(from, to) {
      if (failRename && String(to).includes('.openstudio/assistant/'))
        throw Object.assign(new Error('Sidecar write failed'), { code: 'EIO' });
      await fs.rename(from, to);
    },
  };
  const { store, meta, folder } = await fixture(io);
  const original = await store.get(meta.id);
  failRename = true;
  await expect(
    store.put({
      ...chartFixture('chart-1', { title: 'Must not be saved' }),
      assistant: { sendRows: false, transcript: { entries: [] } },
    }),
  ).rejects.toMatchObject({ message: 'Sidecar write failed', code: 'EIO' });
  expect(await store.get(meta.id)).toEqual(original);
  expect(await store.getMeta(meta.id)).toEqual(meta);
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
});

it('emits no chart events when assistant state is replaced or cleared', async () => {
  const { store, meta } = await fixture();
  const events: unknown[] = [];
  onTestFinished(store.subscribe((event) => events.push(event)));
  await store.putAssistant(meta.id, assistant);
  await store.putAssistant(meta.id, null);
  expect(await store.getAssistant(meta.id)).toBeNull();
  expect(await store.getMeta(meta.id)).toEqual(meta);
  expect(events).toEqual([]);
});

it('serves assistant GET without reading the chart file', async () => {
  let refuseChartReads = false;
  const io: FileStoreFs = {
    ...fs,
    readFile: reads(async (path) => {
      if (refuseChartReads && path.endsWith('.studio.json'))
        throw new Error('Chart body read refused');
    }),
  };
  const { store } = await fixture(io);
  const { app } = testApp({ store });
  refuseChartReads = true;
  const response = await app.request('/_studio/v1/charts/chart-1/assistant');
  expect([response.status, await response.json()]).toEqual([200, assistant]);
});

it.each(['EACCES', 'EISDIR', 'EIO'])(
  'opens the chart with an unreadable sidecar marked for %s and logs only its id and error class',
  async (code) => {
    let refuseReads = false;
    const io: FileStoreFs = {
      ...fs,
      readFile: reads(async (path) => {
        if (refuseReads && path.includes('.openstudio/assistant/'))
          throw Object.assign(new Error('Private contents'), { code });
      }),
    };
    const { store, meta, warnings } = await fixture(io);
    refuseReads = true;
    expect(await store.get(meta.id)).toEqual({
      meta,
      body: JSON.stringify(JSON.parse(chartFixture().body), null, 2),
      assistantUnreadable: true,
    });
    expect(warnings).toEqual([
      {
        level: 'warn',
        time: expect.any(String),
        msg: 'Could not read the chart assistant record.',
        id: meta.id,
        errorClass: 'Error',
      },
    ]);
  },
);

it('an editor on a chart put names its event and still replaces the assistant sidecar', async () => {
  const { store, meta, path } = await fixture();
  const next = { sendRows: false, transcript: { entries: [] } };
  const editor = { id: 'bea', name: 'Bea' };
  const events: unknown[] = [];
  onTestFinished(store.subscribe((event) => events.push(event)));
  const saved = await store.put({ ...chartFixture(), assistant: next }, { editor });
  expect(await store.get(meta.id)).toEqual({
    meta: saved,
    body: JSON.stringify(JSON.parse(chartFixture().body), null, 2),
    assistant: next,
  });
  expect(JSON.parse(await fs.readFile(path, 'utf8'))).toEqual(next);
  expect(events).toEqual([{ id: meta.id, revision: saved.revision, editor }]);
});
