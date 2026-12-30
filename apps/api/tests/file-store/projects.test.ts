/** The folder's project catalogue: durability, joins with chart rows, and the search upgrade. */
import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { parseProject } from '@openstudio/core/project';
import { StaleWriteError, StoreUnavailableError } from '@openstudio/library/errors';
import { EXAMPLES_ID } from '@openstudio/library/projects';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { readIndex } from '../../src/file-store/index-file';
import { tempFolder } from '../helpers/temp-folder';
import { reads } from './fs-seam';

const stores: FileStore[] = [];
afterEach(async () => {
  for (const store of stores.splice(0)) await store.close();
});
async function open(folder: string) {
  const store = await createFileStore(folder, { now: () => 1000 });
  stores.push(store);
  return store;
}
const chartPath = (folder: string, id: string) => join(folder, 'charts', `${id}.studio.json`);
const trashPath = (folder: string, id: string) =>
  join(folder, '.openstudio/trash', `${id}.studio.json`);
const cataloguePath = (folder: string) => join(folder, '.openstudio/projects.json');
const indexPath = (folder: string) => join(folder, '.openstudio/library.json');
const pretty = (id: string, title: string) =>
  JSON.stringify(parseProject(chartFixture(id, { title }).body), null, 2);
const savedCatalogue = async (folder: string) =>
  JSON.parse(await fs.readFile(cataloguePath(folder), 'utf8'));

const revenueSearch = {
  description: 'Annual revenue, 2019–2024 · $ billions',
  notes: 'Rounded example data; fiscal-year reporting periods differ.',
  source: 'Source: Company annual reports (SEC 10-K filings)',
  byline: '',
  columns: ['year', 'revenue', 'company'],
};

test('filing survives reopening the folder and rebuilding a lost index', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const filed = await store.put(chartFixture('filed'));
  const loose = await store.put(chartFixture('loose'));
  const project = await store.projects.create({ name: 'Schools' });
  await store.projects.move(filed.id, project.id);
  await store.close();

  const reopened = await open(folder);
  expect([await reopened.getMeta(filed.id), await reopened.getMeta(loose.id)]).toEqual([
    { ...filed, projectId: project.id },
    loose,
  ]);
  await reopened.close();

  await fs.unlink(indexPath(folder));
  const rebuilt = await open(folder);
  expect([
    await rebuilt.projects.list(),
    (await rebuilt.getMeta(filed.id))?.projectId,
    (await rebuilt.getMeta(loose.id))?.projectId,
    await savedCatalogue(folder),
  ]).toEqual([
    [project],
    project.id,
    undefined,
    { projects: [project], assignments: { [filed.id]: project.id } },
  ]);
});

test('a stale save reports the current filing and the index never stores it', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const meta = await store.put(chartFixture('chart-1'));
  const project = await store.projects.create({ name: 'Transit' });
  await store.projects.move(meta.id, project.id);
  await store.put(chartFixture('chart-1', { title: 'Newer' }), { expectedRevision: 1 });

  const stale = store.put(chartFixture('chart-1', { title: 'Older' }), { expectedRevision: 1 });
  const error = await stale.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(StaleWriteError);
  expect((error as StaleWriteError).current).toEqual(await store.getMeta(meta.id));
  expect((error as StaleWriteError).current?.projectId).toBe(project.id);
  await store.close();
  expect(Object.keys((await readIndex(folder))?.charts['chart-1'].meta ?? {})).not.toContain(
    'projectId',
  );
});

test('an outside edit keeps its filing and a new outside chart starts unfiled', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const meta = await store.put(chartFixture('chart-1'));
  const project = await store.projects.create({ name: 'Budgets' });
  await store.projects.move(meta.id, project.id);

  await fs.writeFile(chartPath(folder, 'chart-1'), pretty('chart-1', 'Edited outside'));
  await fs.writeFile(chartPath(folder, 'outside'), pretty('outside', 'Dropped in'));
  const listed = await store.list();
  expect(
    listed
      .map(({ id, title, revision, projectId }) => ({ id, title, revision, projectId }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  ).toEqual([
    { id: 'chart-1', title: 'Edited outside', revision: 2, projectId: project.id },
    { id: 'outside', title: 'Dropped in', revision: 1, projectId: undefined },
  ]);
});

test('an assignment whose chart vanished while closed never attaches to a new file with its id', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const meta = await store.put(chartFixture('chart-1'));
  const project = await store.projects.create({ name: 'Health' });
  await store.projects.move(meta.id, project.id);
  await store.close();
  await fs.unlink(chartPath(folder, 'chart-1'));
  await fs.unlink(indexPath(folder));

  const reopened = await open(folder);
  expect(await savedCatalogue(folder)).toEqual({ projects: [project], assignments: {} });
  await fs.writeFile(chartPath(folder, 'chart-1'), pretty('chart-1', 'Someone else'));
  expect((await reopened.getMeta('chart-1'))?.projectId).toBeUndefined();
});

test.each([
  ['text that is not JSON', async (folder: string) => fs.writeFile(cataloguePath(folder), '{oops')],
  [
    'JSON of the wrong shape',
    async (folder: string) =>
      fs.writeFile(cataloguePath(folder), JSON.stringify({ projects: [{ id: 'p' }] })),
  ],
  [
    'a link to another file',
    async (folder: string) => {
      const target = join(folder, 'elsewhere.json');
      await fs.writeFile(target, JSON.stringify({ projects: [], assignments: {} }));
      await fs.symlink(target, cataloguePath(folder));
    },
  ],
])('a catalogue holding %s is refused, left as is, and charts still open', async (_kind, plant) => {
  const folder = tempFolder('openstudio-projects-');
  const first = await open(folder);
  const meta = await first.put(chartFixture('chart-1'));
  await first.close();
  await plant(folder);
  const before = await fs.lstat(cataloguePath(folder));

  const store = await open(folder);
  await expect(store.projects.list()).rejects.toBeInstanceOf(StoreUnavailableError);
  await expect(store.projects.create({ name: 'Lost' })).rejects.toBeInstanceOf(
    StoreUnavailableError,
  );
  await expect(store.projects.move(meta.id, null)).rejects.toBeInstanceOf(StoreUnavailableError);
  expect(await store.list()).toEqual([meta]);
  await store.delete(meta.id, 10);
  const events: unknown[] = [];
  store.subscribe((event) => events.push(event));
  const assistant = join(folder, '.openstudio/assistant');
  await fs.mkdir(assistant, { recursive: true });
  await fs.writeFile(join(assistant, 'chart-1.json'), '{}');
  expect(await store.purge(11)).toBe(1);
  expect([
    await store.list({ includeDeleted: true }),
    await fs.readdir(assistant),
    await fs.readdir(join(folder, '.openstudio/thumbs')),
    events,
  ]).toEqual([[], [], [], [{ id: meta.id, revision: meta.revision + 2 }]]);
  const after = await fs.lstat(cataloguePath(folder));
  expect([after.ino, after.mtimeMs, after.isSymbolicLink()]).toEqual([
    before.ino,
    before.mtimeMs,
    before.isSymbolicLink(),
  ]);
});

test('concurrent moves and project changes all reach disk', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const ids = ['a', 'b', 'c', 'd'];
  for (const id of ids) await store.put(chartFixture(id));
  const project = await store.projects.create({ name: 'Jobs' });

  const [, , , , added] = await Promise.all([
    store.projects.move('a', project.id),
    store.projects.move('b', project.id),
    store.projects.move('c', EXAMPLES_ID),
    store.projects.update(project.id, { note: 'Weekly' }),
    store.projects.create({ name: 'Housing' }),
    store.projects.move('d', project.id),
  ]);
  await store.close();

  const reopened = await open(folder);
  const metas = await Promise.all(ids.map((id) => reopened.getMeta(id)));
  expect([metas.map((meta) => meta?.projectId), await reopened.projects.list()]).toEqual([
    [project.id, project.id, EXAMPLES_ID, project.id],
    [added, { ...project, note: 'Weekly' }],
  ]);
});

test('closing waits for a pending move to reach disk', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  await store.put(chartFixture('chart-1'));
  const project = await store.projects.create({ name: 'Elections' });

  const moving = store.projects.move('chart-1', project.id);
  await store.close();
  await moving;
  expect((await savedCatalogue(folder)).assignments).toEqual({ 'chart-1': project.id });
});

test('a targeted purge removes only the confirmed trash and never a live chart’s shadow', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const live = await store.put(chartFixture('live'));
  await store.delete(live.id, 1000);
  await fs.utimes(trashPath(folder, 'live'), new Date(500), new Date(500));
  await fs.writeFile(chartPath(folder, 'live'), pretty('live', 'Back again'));
  for (const id of ['confirmed', 'kept', 'unlisted']) {
    await store.put(chartFixture(id));
    await store.delete(id, 10);
  }
  const project = await store.projects.create({ name: 'Courts' });
  await store.projects.move('confirmed', project.id);

  const result = await store.purgeRemoved(2000, {
    only: ['live', 'confirmed', 'kept'],
    keep: ['kept'],
  });
  expect([
    result,
    (await fs.readdir(join(folder, '.openstudio/trash'))).sort(),
    (await savedCatalogue(folder)).assignments,
  ]).toEqual([
    { purged: 1, removed: ['confirmed'] },
    ['kept.studio.json', 'live.studio.json', 'unlisted.studio.json'],
    {},
  ]);
});

test('project listeners hear each change that reached disk and nothing else', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  await store.put(chartFixture('chart-1'));
  const heard: number[] = [];
  const stop = store.subscribeProjects(() => heard.push(heard.length + 1));

  const project = await store.projects.create({ name: 'Weather' });
  await expect(store.projects.create({ name: 'weather' })).rejects.toThrow();
  await expect(store.projects.move('missing', project.id)).rejects.toThrow();
  await store.projects.move('chart-1', project.id);
  stop();
  await store.projects.create({ name: 'Farms' });
  expect(heard).toEqual([1, 2]);
});

test('reopening adds search to older live and trashed rows once, changing nothing else', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const live = await store.put(chartFixture('live'));
  await store.put(chartFixture('trashed'));
  await store.delete('trashed', 50);
  const trashed = await store.getMeta('trashed');
  if (!trashed) throw new Error('Missing trashed chart');
  await store.close();
  const index = await readIndex(folder);
  if (!index) throw new Error('Missing index');
  for (const entry of Object.values(index.charts)) delete entry.meta.search;
  await fs.writeFile(indexPath(folder), JSON.stringify(index));
  const bodies = [
    await fs.readFile(chartPath(folder, 'live'), 'utf8'),
    await fs.readFile(trashPath(folder, 'trashed'), 'utf8'),
  ];

  const upgraded = await open(folder);
  expect([await upgraded.getMeta('live'), await upgraded.getMeta('trashed')]).toEqual([
    { ...live, search: revenueSearch },
    { ...trashed, search: revenueSearch },
  ]);
  const withSearch = Object.fromEntries(
    Object.entries(index.charts).map(([id, entry]) => [
      id,
      { ...entry, meta: { ...entry.meta, search: revenueSearch } },
    ]),
  );
  expect(Object.keys(withSearch).sort()).toEqual(['live', 'trashed']);
  expect((await readIndex(folder))?.charts).toEqual(withSearch);
  expect([
    await fs.readFile(chartPath(folder, 'live'), 'utf8'),
    await fs.readFile(trashPath(folder, 'trashed'), 'utf8'),
  ]).toEqual(bodies);
  await upgraded.close();

  const written = await fs.stat(indexPath(folder));
  await open(folder);
  const reread = await fs.stat(indexPath(folder));
  expect([reread.ino, reread.mtimeMs]).toEqual([written.ino, written.mtimeMs]);
});

test('repairing a broken catalogue retains filing until a different file returns', async () => {
  const folder = tempFolder('openstudio-projects-');
  const first = await open(folder);
  await first.put(chartFixture('gone'));
  const project = await first.projects.create({ name: 'Work' });
  await first.projects.move('gone', project.id);
  await first.close();
  const saved = await fs.readFile(cataloguePath(folder));
  await fs.writeFile(cataloguePath(folder), '?');
  const store = await open(folder);
  await fs.unlink(chartPath(folder, 'gone'));
  expect(await store.list()).toEqual([]);
  await fs.writeFile(cataloguePath(folder), saved);
  expect(await store.projects.list()).toEqual([project]);
  expect(await savedCatalogue(folder)).toEqual({
    projects: [project],
    assignments: { gone: project.id },
  });
  expect(
    (await store.put(chartFixture('gone', { title: 'Different chart' }))).projectId,
  ).toBeUndefined();
});
test('a catalogue pointing at a missing project cannot be overwritten', async () => {
  const folder = tempFolder('openstudio-projects-');
  const first = await open(folder);
  await first.put(chartFixture('chart'));
  await first.close();
  const saved = { projects: [], assignments: { chart: 'missing' } };
  await fs.writeFile(cataloguePath(folder), JSON.stringify(saved));
  const store = await open(folder);
  await expect(store.projects.create({ name: 'Lost' })).rejects.toBeInstanceOf(
    StoreUnavailableError,
  );
  expect(await savedCatalogue(folder)).toEqual(saved);
});

test('a catalogue broken outside the editor is not overwritten by a queued project change', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const existing = await store.projects.create({ name: 'Maps' });
  await fs.writeFile(cataloguePath(folder), '{oops');
  await expect(store.projects.update(existing.id, { name: 'Work' })).rejects.toBeInstanceOf(
    StoreUnavailableError,
  );
  expect(await fs.readFile(cataloguePath(folder), 'utf8')).toBe('{oops');
});

test('chart reads retain the last committed filing while the watcher reloads the catalogue', async () => {
  const folder = tempFolder('openstudio-projects-');
  const entered = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<void>();
  let watching = false;
  const store = await createFileStore(folder, {
    now: () => 1000,
    fs: {
      ...fs,
      readFile: reads(async (path) => {
        if (!watching || path !== cataloguePath(folder)) return;
        entered.resolve();
        await proceed.promise;
      }),
    },
  });
  stores.push(store);
  const chart = await store.put(chartFixture('filed'));
  await store.projects.move(chart.id, EXAMPLES_ID);
  watching = true;
  const refresh = store.changed('.openstudio/projects.json');
  try {
    await entered.promise;
    expect(await store.list()).toEqual([{ ...chart, projectId: EXAMPLES_ID }]);
  } finally {
    proceed.resolve();
    await refresh;
  }
});

test('a synced catalogue can arrive before its new chart, even across a project edit', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const project = await store.projects.create({ name: 'News' });
  const assignments = { arrivals: project.id };
  await fs.writeFile(cataloguePath(folder), JSON.stringify({ projects: [project], assignments }));
  await store.changed('.openstudio/projects.json');
  const updated = await store.projects.update(project.id, { note: 'Monday' });
  await fs.writeFile(chartPath(folder, 'arrivals'), pretty('arrivals', 'Arrivals'));
  await store.changed('arrivals.studio.json');
  expect(await savedCatalogue(folder)).toEqual({ projects: [updated], assignments });
  expect((await store.getMeta('arrivals'))?.projectId).toBe(project.id);
});

test('a broken outside replacement preserves known filing and reports the read failure until repaired', async () => {
  const folder = tempFolder('openstudio-projects-');
  const store = await open(folder);
  const chart = await store.put(chartFixture('filed'));
  await store.projects.move(chart.id, EXAMPLES_ID);
  await fs.writeFile(cataloguePath(folder), '{');
  await store.changed('.openstudio/projects.json');
  await expect(store.projects.list()).rejects.toBeInstanceOf(StoreUnavailableError);
  expect(await store.list()).toEqual([{ ...chart, projectId: EXAMPLES_ID }]);
  await fs.writeFile(cataloguePath(folder), JSON.stringify({ projects: [], assignments: {} }));
  await store.changed('.openstudio/projects.json');
  expect(await store.projects.list()).toEqual([]);
  expect(await store.list()).toEqual([chart]);
});
