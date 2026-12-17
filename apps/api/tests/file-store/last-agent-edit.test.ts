import { expect, onTestFinished, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { serializeProject } from '@openstudio/core/project';
import { StaleWriteError } from '@openstudio/library/errors';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import type { PutOptions } from '@openstudio/library/types';
import { createFileStore, type FileStoreFs } from '../../src/file-store/file-store';
import { tempFolder } from '../helpers/temp-folder';

type Origin = NonNullable<PutOptions['origin']>;

/** A batch whose labels and references carry text a summary must never keep. */
const SORT_SUBTITLE_NOTE: Origin = {
  by: 'Claude Code',
  changes: [
    { operation: 'sorting.setOrder', label: 'Sort the bars by Salary 98,000', ref: 'axis:y' },
    {
      operation: 'text.set',
      label: 'Set the description to “Jane Roe, SSN 123”',
      ref: 'chrome:subtitle',
    },
    { operation: 'annotation.add', label: 'Add the note “Private”', ref: 'annotation:a-1' },
  ],
};
const SORT_SUBTITLE_NOTE_SUMMARY = {
  client: 'Claude Code',
  changes: ['Changed the sort order', 'Edited the subtitle', 'Added an annotation'],
};
const THEME: Origin = { by: 'Cursor', changes: [{ operation: 'theme.apply', label: 'Apply X' }] };

async function openStore(folder: string, fsOverride?: FileStoreFs) {
  const store = await createFileStore(folder, {
    now: () => 100,
    ...(fsOverride ? { fs: fsOverride } : {}),
  });
  onTestFinished(() => store.close());
  return store;
}

const body = (title: string) => serializeProject(titledChart(title));
const chartPath = (folder: string, id = 'chart-1') => join(folder, 'charts', `${id}.studio.json`);

test('the latest committed agent batch is the summary, with no label or reference text', async () => {
  const store = await openStore(tempFolder('studio-agent-edit-'));
  await store.put(chartFixture(), { expectedRevision: null });
  await store.put(chartFixture('chart-1', {}, body('One')), {
    expectedRevision: 1,
    origin: THEME,
  });
  const earlier = store.lastAgentEdit('chart-1');
  await store.put(chartFixture('chart-1', {}, body('Two')), {
    expectedRevision: 2,
    origin: SORT_SUBTITLE_NOTE,
  });
  const summary = store.lastAgentEdit('chart-1');
  expect([earlier, summary]).toEqual([
    { revision: 2, client: 'Cursor', changes: ['Applied a theme'] },
    { revision: 3, ...SORT_SUBTITLE_NOTE_SUMMARY },
  ]);
  expect(JSON.stringify(summary)).not.toMatch(/Salary|Jane|SSN|Private|axis:|annotation:|Sort the/);
});

test('personal saves after an agent batch keep that batch and its revision', async () => {
  const store = await openStore(tempFolder('studio-agent-edit-'));
  await store.put(chartFixture(), { expectedRevision: null, origin: SORT_SUBTITLE_NOTE });
  await store.put(chartFixture('chart-1', {}, body('Mine')), { expectedRevision: 1 });
  await store.put(chartFixture('chart-1', {}, body('Mine again')), {
    expectedRevision: 2,
    editor: { id: 'member-1', name: 'Bea' },
  });
  expect([(await store.getMeta('chart-1'))?.revision, store.lastAgentEdit('chart-1')]).toEqual([
    3,
    { revision: 1, ...SORT_SUBTITLE_NOTE_SUMMARY },
  ]);
});

test('an agent write that fails leaves the earlier summary in place', async () => {
  const folder = tempFolder('studio-agent-edit-');
  let failRename = false;
  const store = await openStore(folder, {
    ...fs,
    rename: async (from, to) => {
      if (failRename) throw Object.assign(new Error('disk gone'), { code: 'EIO' });
      return fs.rename(from, to);
    },
  });
  await store.put(chartFixture(), { expectedRevision: null, origin: THEME });
  const stale = store.put(chartFixture('chart-1', {}, body('Stale')), {
    expectedRevision: 7,
    origin: SORT_SUBTITLE_NOTE,
  });
  await expect(stale).rejects.toBeInstanceOf(StaleWriteError);
  await expect(
    store.put({ meta: { id: 'chart-1' }, body: '{' }, { origin: SORT_SUBTITLE_NOTE }),
  ).rejects.toThrow();
  failRename = true;
  const unwritten = store.put(chartFixture('chart-1', {}, body('Lost')), {
    expectedRevision: 1,
    origin: SORT_SUBTITLE_NOTE,
  });
  await expect(unwritten).rejects.toThrow('disk gone');
  failRename = false;
  expect([(await store.getMeta('chart-1'))?.revision, store.lastAgentEdit('chart-1')]).toEqual([
    1,
    { revision: 1, client: 'Cursor', changes: ['Applied a theme'] },
  ]);
});

test('deleting a chart forgets its summary, and restoring it does not bring it back', async () => {
  const store = await openStore(tempFolder('studio-agent-edit-'));
  await store.put(chartFixture(), { expectedRevision: null, origin: THEME });
  expect(store.lastAgentEdit('chart-1')).not.toBeNull();
  await store.delete('chart-1', 200);
  const deleted = store.lastAgentEdit('chart-1');
  await store.restore('chart-1');
  expect([deleted, store.lastAgentEdit('chart-1')]).toEqual([null, null]);
});

test('a purged chart whose id is used again starts without a summary', async () => {
  const store = await openStore(tempFolder('studio-agent-edit-'));
  await store.put(chartFixture(), { expectedRevision: null, origin: THEME });
  await store.delete('chart-1', 200);
  expect(await store.purgeRemoved(300)).toEqual({ purged: 1, removed: ['chart-1'] });
  await store.put(chartFixture('chart-1', {}, body('New chart')), { expectedRevision: null });
  expect(store.lastAgentEdit('chart-1')).toBeNull();
});

test('a chart file replaced outside the store forgets the summary, and an unchanged touch keeps it', async () => {
  const folder = tempFolder('studio-agent-edit-');
  const store = await openStore(folder);
  await store.put(chartFixture(), { expectedRevision: null, origin: THEME });
  const before = await fs.readFile(chartPath(folder), 'utf8');
  await fs.writeFile(chartPath(folder), before);
  await fs.utimes(chartPath(folder), new Date(5000), new Date(5000));
  await store.changed('chart-1.studio.json');
  const touched = store.lastAgentEdit('chart-1');
  await fs.writeFile(chartPath(folder), body('Replaced by another program'));
  await store.changed('chart-1.studio.json');
  expect([touched, store.lastAgentEdit('chart-1')]).toEqual([
    { revision: 1, client: 'Cursor', changes: ['Applied a theme'] },
    null,
  ]);
});

test('a chart removed outside the store starts without a summary when its id is saved again', async () => {
  const folder = tempFolder('studio-agent-edit-');
  const store = await openStore(folder);
  await store.put(chartFixture(), { expectedRevision: null, origin: THEME });
  await fs.unlink(chartPath(folder));
  expect(await store.getMeta('chart-1')).toBeNull();
  await store.put(chartFixture('chart-1', {}, body('A different chart')), {
    expectedRevision: null,
  });
  expect([(await store.getMeta('chart-1'))?.revision, store.lastAgentEdit('chart-1')]).toEqual([
    3,
    null,
  ]);
});

test('closing the store and opening the folder again remembers no summary', async () => {
  const folder = tempFolder('studio-agent-edit-');
  const first = await createFileStore(folder, { now: () => 100 });
  await first.put(chartFixture(), { expectedRevision: null, origin: THEME });
  await first.close();
  const closed = first.lastAgentEdit('chart-1');
  const reopened = await openStore(folder);
  expect([
    closed,
    (await reopened.getMeta('chart-1'))?.revision,
    reopened.lastAgentEdit('chart-1'),
  ]).toEqual([null, 1, null]);
});

test('each chart has its own summary', async () => {
  const store = await openStore(tempFolder('studio-agent-edit-'));
  await store.put(chartFixture(), { expectedRevision: null, origin: THEME });
  await store.put(chartFixture('chart-2'), { expectedRevision: null });
  await store.put(chartFixture('chart-3'), { expectedRevision: null, origin: SORT_SUBTITLE_NOTE });
  expect(['chart-1', 'chart-2', 'chart-3', 'chart-4'].map((id) => store.lastAgentEdit(id))).toEqual(
    [
      { revision: 1, client: 'Cursor', changes: ['Applied a theme'] },
      null,
      { revision: 1, ...SORT_SUBTITLE_NOTE_SUMMARY },
      null,
    ],
  );
});

test('the summary stays out of the chart file, the index and the assistant sidecar', async () => {
  const folder = tempFolder('studio-agent-edit-');
  const store = await openStore(folder);
  await store.put(chartFixture(), { expectedRevision: null, origin: SORT_SUBTITLE_NOTE });
  await store.hold(async () => {});
  const files = await Promise.all(
    [chartPath(folder), join(folder, '.openstudio/library.json')].map((path) =>
      fs.readFile(path, 'utf8'),
    ),
  );
  const sidecars = await fs.readdir(join(folder, '.openstudio')).catch(() => []);
  expect(files.filter((text) => /Claude Code|Changed the sort order|sorting\./.test(text))).toEqual(
    [],
  );
  expect(sidecars.filter((name) => /agent/i.test(name))).toEqual([]);
});
