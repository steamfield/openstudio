/** Creating, changing and deleting projects, and Undo bringing back the same project. */
import { StoreUnavailableError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartStore } from '@openstudio/library/types';
import { expect, it, onTestFinished, vi } from 'vitest';
import { onProjectsChanged } from './library-events';
import {
  createLibraryProject,
  deleteLibraryProject,
  updateLibraryProject,
} from './project-actions';

const location = { kind: 'browser' } as const;

/** Holds a chart's edit lock the way another tab's editor does, until the test ends. */
async function openInAnotherTab(id: string) {
  let release = () => {};
  await new Promise<void>((resolve) => {
    void navigator.locks.request(`openstudio.chart.${id}`, () => {
      resolve();
      return new Promise<void>((done) => {
        release = done;
      });
    });
  });
  onTestFinished(() => release());
}

function countProjectNotices() {
  const notices: string[] = [];
  onTestFinished(onProjectsChanged(() => notices.push('projects')));
  return notices;
}

it('tells this tab when a project is created or changed', async () => {
  const store = createMemoryStore();
  const notices = countProjectNotices();
  const p = await createLibraryProject(store, location, { name: ' Schools ', note: 'Due Friday' });
  const renamed = await updateLibraryProject(store, location, p.id, { name: 'Texas schools' });
  expect([notices, await store.projects.list()]).toEqual([
    ['projects', 'projects'],
    [{ ...p, name: 'Texas schools' }],
  ]);
  expect(renamed).toEqual({ ...p, name: 'Texas schools' });
});

it('refuses a duplicate name and tells no tab', async () => {
  const store = createMemoryStore();
  await createLibraryProject(store, location, { name: 'Schools' });
  const notices = countProjectNotices();
  await expect(createLibraryProject(store, location, { name: 'schools' })).rejects.toThrow(
    'A project named Schools already exists.',
  );
  expect(notices).toEqual([]);
});

it('deleting with Trash skips the chart open in another tab and Undo refiles every member', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(500);
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const store = createMemoryStore();
  const p = await createLibraryProject(store, location, { name: 'Schools', note: 'Due Friday' });
  for (const [id, title] of [
    ['open', 'Enrollment'],
    ['live', 'Spending'],
    ['trashed', 'Old draft'],
    ['outside', 'Weather'],
  ])
    await store.put(chartFixture(id, { title }));
  for (const id of ['open', 'live', 'trashed']) await store.projects.move(id, p.id);
  await store.delete('trashed', 200);
  const before = await store.list({ includeDeleted: true });
  await openInAnotherTab('open');
  const deletion = await deleteLibraryProject(store, location, p, true);
  expect([deletion.message, deletion.failed]).toEqual([
    'Deleted Schools and moved 1 chart to Trash. 1 is open in another tab: Enrollment. Charts left out are in no project now.',
    ['open'],
  ]);
  expect([
    await store.projects.list(),
    (await store.list({ includeDeleted: true })).map((c) => [c.id, c.projectId, c.deletedAt]),
  ]).toEqual([
    [],
    [
      ['open', undefined, undefined],
      ['live', undefined, 500],
      ['trashed', undefined, 200],
      ['outside', undefined, undefined],
    ],
  ]);
  const undone = await deletion.undo?.();
  expect([undone, await store.projects.list()]).toEqual([
    { message: 'Restored Schools with 3 charts.', failed: [] },
    [p],
  ]);
  expect(
    (await store.list({ includeDeleted: true })).map((c) => [c.id, c.projectId, c.deletedAt]),
  ).toEqual(before.map((c) => [c.id, c.projectId, c.deletedAt]));
});

it('Undo brings back an archived project archived, with its charts filed in it', async () => {
  const store = createMemoryStore();
  const p = await createLibraryProject(store, location, { name: 'Election' });
  const chart = await store.put(chartFixture());
  await store.projects.move(chart.id, p.id);
  const archived = await updateLibraryProject(store, location, p.id, { archived: true });
  const deletion = await deleteLibraryProject(store, location, archived, false);
  expect(deletion).toMatchObject({
    message: 'Deleted Election. Its 1 chart is in no project now.',
    failed: [],
  });
  await deletion.undo?.();
  expect([await store.projects.list(), await store.list()]).toEqual([
    [archived],
    [{ ...chart, projectId: p.id }],
  ]);
});

it('Undo leaves a chart filed in another project since the deletion where it is', async () => {
  const store = createMemoryStore();
  const p = await createLibraryProject(store, location, { name: 'Schools' });
  const other = await createLibraryProject(store, location, { name: 'Budgets' });
  for (const [id, title] of [
    ['a', 'Spending'],
    ['b', 'Enrollment'],
  ]) {
    await store.put(chartFixture(id, { title }));
    await store.projects.move(id, p.id);
  }
  const deletion = await deleteLibraryProject(store, location, p, false);
  await store.projects.move('b', other.id);
  const undone = await deletion.undo?.();
  expect([undone, (await store.list()).map(({ id, projectId }) => [id, projectId])]).toEqual([
    {
      message: 'Restored Schools with 1 chart. 1 changed since and was left as it is: Enrollment.',
      failed: [],
    },
    [
      ['a', p.id],
      ['b', other.id],
    ],
  ]);
});

it('a second Undo of the same deletion is refused and changes nothing', async () => {
  const store = createMemoryStore();
  const p = await createLibraryProject(store, location, { name: 'Schools' });
  const deletion = await deleteLibraryProject(store, location, p, false);
  await deletion.undo?.();
  await expect(deletion.undo?.()).rejects.toThrow('This project can no longer be restored.');
  expect(await store.projects.list()).toEqual([p]);
});

/** A Schools project holding Spending (a) and Enrollment (b). */
async function schoolsWithTwoCharts(store: ChartStore) {
  const p = await createLibraryProject(store, location, { name: 'Schools' });
  for (const [id, title] of [
    ['a', 'Spending'],
    ['b', 'Enrollment'],
  ]) {
    await store.put(chartFixture(id, { title }));
    await store.projects.move(id, p.id);
  }
  return p;
}

it('Undo that cannot refile the charts still brings the project back and names every chart left out', async () => {
  const store = createMemoryStore();
  const p = await schoolsWithTwoCharts(store);
  const deletion = await deleteLibraryProject(store, location, p, false);
  const list = vi
    .spyOn(store.projects, 'list')
    .mockRejectedValue(new StoreUnavailableError('Offline.'));
  const undone = await deletion.undo?.();
  list.mockRestore();
  expect([
    undone,
    await store.projects.list(),
    (await store.list()).map(({ id, projectId }) => [id, projectId]),
  ]).toEqual([
    {
      message:
        'Restored Schools with 0 of 2 charts. Spending, Enrollment: Chart storage is not working. Reload the page and try again.',
      failed: ['a', 'b'],
    },
    [p],
    [
      ['a', undefined],
      ['b', undefined],
    ],
  ]);
});

it('Undo refiles a chart taken out of Trash by hand since, without calling it changed', async () => {
  const store = createMemoryStore();
  const p = await schoolsWithTwoCharts(store);
  const deletion = await deleteLibraryProject(store, location, p, true);
  await store.restore('a');
  const undone = await deletion.undo?.();
  expect([
    undone,
    (await store.list()).map(({ id, projectId, deletedAt }) => [id, projectId, deletedAt]),
  ]).toEqual([
    { message: 'Restored Schools with 2 charts.', failed: [] },
    [
      ['a', p.id, undefined],
      ['b', p.id, undefined],
    ],
  ]);
});

it('Undo names a chart removed for good since once', async () => {
  const store = createMemoryStore();
  const p = await schoolsWithTwoCharts(store);
  const deletion = await deleteLibraryProject(store, location, p, true);
  await store.purge(Number.MAX_SAFE_INTEGER, { only: ['a'] });
  const undone = await deletion.undo?.();
  expect([undone, (await store.list()).map(({ id, projectId }) => [id, projectId])]).toEqual([
    {
      message: 'Restored Schools with 1 chart. 1 changed since and was left as it is: Spending.',
      failed: [],
    },
    [['b', p.id]],
  ]);
});

it('Undo does not count a chart it could not take out of Trash as restored', async () => {
  const store = createMemoryStore();
  const p = await schoolsWithTwoCharts(store);
  const deletion = await deleteLibraryProject(store, location, p, true);
  const restore = store.restore.bind(store);
  vi.spyOn(store, 'restore').mockImplementation((id) =>
    id === 'a' ? Promise.reject(new StoreUnavailableError('Offline.')) : restore(id),
  );
  const undone = await deletion.undo?.();
  expect([
    undone,
    (await store.list({ includeDeleted: true })).map(({ id, deletedAt }) => [id, deletedAt]),
  ]).toEqual([
    {
      message:
        'Restored Schools with 1 of 2 charts. Spending: Chart storage is not working. Reload the page and try again.',
      failed: ['a'],
    },
    [
      ['a', expect.any(Number)],
      ['b', undefined],
    ],
  ]);
});
