/** Bulk moves, deletes, restores and removals over a selection, with one notice and one Undo. */
import { StoreUnavailableError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartStore } from '@openstudio/library/types';
import { expect, it, onTestFinished, vi } from 'vitest';
import { actOnCharts } from './bulk-actions';
import { onLibraryChange } from './library-events';

const location = { kind: 'browser' } as const;

/** Holds a chart's edit lock the way another tab's editor does, until the test ends. */
async function openInAnotherTab(id: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    void navigator.locks.request(`openstudio.chart.${id}`, () => {
      resolve();
      return new Promise<void>((done) => {
        release = done;
      });
    });
  });
  await held;
  onTestFinished(() => release());
}

function freezeDate(at: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at);
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

async function seed(store: ChartStore, titles: string[]) {
  for (const [i, title] of titles.entries())
    await store.put(chartFixture(`chart-${i + 1}`, { title, updatedAt: 100 + i }));
  return store.list();
}

it.each([
  ['an archived project', 'archived', 'Unarchive this project before moving charts into it.'],
  ['a project that no longer exists', 'missing', 'This project no longer exists.'],
  ['a destination that is not a project id', 7, 'Choose a project for the charts.'],
] as const)('refuses to move charts to %s and moves none', async (_, destination, message) => {
  const store = createMemoryStore();
  const archived = await store.projects.create({ name: 'Done' });
  await store.projects.update(archived.id, { archived: true });
  const charts = await seed(store, ['Spending', 'Enrollment']);
  const projectId = destination === 'archived' ? archived.id : (destination as string);
  await expect(actOnCharts(store, location, charts, { kind: 'move', projectId })).rejects.toThrow(
    message,
  );
  expect(await store.list()).toEqual(charts);
});

it('moves a chart that is open in another tab, since a move needs no edit lock', async () => {
  const store = createMemoryStore();
  const p = await store.projects.create({ name: 'Schools' });
  const [chart] = await seed(store, ['Enrollment']);
  await openInAnotherTab(chart.id);
  const moved = await actOnCharts(store, location, [chart], { kind: 'move', projectId: p.id });
  expect([moved.message, moved.failed, await store.list()]).toEqual([
    'Moved 1 chart to Schools.',
    [],
    [{ ...chart, projectId: p.id }],
  ]);
});

it('names a chart that no longer exists and moves the rest', async () => {
  const store = createMemoryStore();
  const charts = await seed(store, ['Spending']);
  const gone = chartFixture('gone', { title: 'Gone' }).meta;
  const moved = await actOnCharts(store, location, [...charts, gone], {
    kind: 'move',
    projectId: null,
  });
  expect([moved.message, moved.failed]).toEqual([
    'Moved 1 of 2 charts to No project. Gone: This chart is no longer in this browser. Refresh the list.',
    ['gone'],
  ]);
});

it('Undo of a move refiles a chart in its archived project and keeps the project archived', async () => {
  const store = createMemoryStore();
  const old = await store.projects.create({ name: 'Election' });
  const next = await store.projects.create({ name: 'Budgets' });
  const [chart] = await seed(store, ['Turnout']);
  await store.projects.move(chart.id, old.id);
  const before = await store.list();
  const moved = await actOnCharts(store, location, before, { kind: 'move', projectId: next.id });
  const archived = await store.projects.update(old.id, { archived: true });
  const undone = await moved.undo?.();
  expect([undone, await store.list(), await store.projects.list()]).toEqual([
    { message: 'Moved 1 chart back.', failed: [] },
    before,
    [{ ...next }, archived],
  ]);
});

it('Undo of a move files a chart in no project when its old project was deleted', async () => {
  const store = createMemoryStore();
  const old = await store.projects.create({ name: 'Election' });
  const next = await store.projects.create({ name: 'Budgets' });
  const [chart] = await seed(store, ['Turnout']);
  await store.projects.move(chart.id, old.id);
  const moved = await actOnCharts(store, location, await store.list(), {
    kind: 'move',
    projectId: next.id,
  });
  await store.projects.remove(old.id);
  await moved.undo?.();
  expect(await store.list()).toEqual([{ ...chart }]);
});

it('Undo of a move leaves a chart that was moved again since where it is', async () => {
  const store = createMemoryStore();
  const first = await store.projects.create({ name: 'Schools' });
  const later = await store.projects.create({ name: 'Budgets' });
  const charts = await seed(store, ['Spending', 'Enrollment']);
  const moved = await actOnCharts(store, location, charts, { kind: 'move', projectId: first.id });
  await store.projects.move('chart-2', later.id);
  const undone = await moved.undo?.();
  expect([undone, await store.list()]).toEqual([
    {
      message: 'Moved 1 chart back. 1 changed since and was left as it is: Enrollment.',
      failed: [],
    },
    [{ ...charts[0], projectId: later.id }, charts[1]],
  ]);
});

it('deletes a selection except the chart open in another tab, and Undo restores the rest to their projects', async () => {
  freezeDate(500);
  const store = createMemoryStore();
  const p = await store.projects.create({ name: 'Schools' });
  await seed(store, ['Spending', 'Enrollment', 'Budget']);
  await store.projects.move('chart-1', p.id);
  const before = await store.list();
  await openInAnotherTab('chart-2');
  const deleted = await actOnCharts(store, location, before, { kind: 'delete' });
  expect([deleted.message, deleted.failed, await store.list()]).toEqual([
    'Moved 2 of 3 charts to Trash. 1 is open in another tab: Enrollment.',
    ['chart-2'],
    [before.find(({ id }) => id === 'chart-2')],
  ]);
  const undone = await deleted.undo?.();
  expect([undone, (await store.list()).map(({ id, projectId }) => ({ id, projectId }))]).toEqual([
    { message: 'Restored 2 charts.', failed: [] },
    [
      { id: 'chart-3', projectId: undefined },
      { id: 'chart-2', projectId: undefined },
      { id: 'chart-1', projectId: p.id },
    ],
  ]);
});

it('Undo of a delete leaves a chart that was restored and deleted again since', async () => {
  freezeDate(500);
  const store = createMemoryStore();
  const charts = await seed(store, ['Spending', 'Enrollment']);
  const deleted = await actOnCharts(store, location, charts, { kind: 'delete' });
  await store.restore('chart-1');
  await store.delete('chart-1', 900);
  const undone = await deleted.undo?.();
  expect([undone, (await store.list({ includeDeleted: true })).map((c) => c.deletedAt)]).toEqual([
    { message: 'Restored 1 chart. 1 changed since and was left as it is: Spending.', failed: [] },
    [undefined, 900],
  ]);
});

it('restores from Trash and Undo moves back only the charts nothing has saved since', async () => {
  freezeDate(500);
  const store = createMemoryStore();
  const charts = await seed(store, ['Spending', 'Enrollment']);
  for (const { id } of charts) await store.delete(id, 300);
  const trash = await store.list({ includeDeleted: true });
  const restored = await actOnCharts(store, location, trash, { kind: 'restore' });
  expect([restored.message, restored.failed, (await store.list()).map(({ id }) => id)]).toEqual([
    'Restored 2 charts.',
    [],
    ['chart-2', 'chart-1'],
  ]);
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('The restored chart is missing.');
  await store.put({ ...saved, meta: { ...saved.meta, updatedAt: 600 } });
  const undone = await restored.undo?.();
  expect([undone, (await store.list()).map(({ id }) => id)]).toEqual([
    {
      message: 'Moved 1 chart back to Trash. 1 changed since and was left as it is: Spending.',
      failed: [],
    },
    ['chart-1'],
  ]);
});

it('removes only the selected charts for good, keeping other deleted charts and one restored since', async () => {
  const store = createMemoryStore();
  await seed(store, ['Spending', 'Enrollment', 'Budget']);
  for (const id of ['chart-1', 'chart-2', 'chart-3']) await store.delete(id, 300);
  const trash = await store.list({ includeDeleted: true });
  const selected = trash.filter(({ id }) => id !== 'chart-3');
  await store.restore('chart-2');
  const removed = await actOnCharts(store, location, selected, { kind: 'purge' });
  expect([removed, (await store.list({ includeDeleted: true })).map(({ id }) => id)]).toEqual([
    {
      message:
        'Removed 1 of 2 charts for good. Enrollment: This chart changed in another tab. Refresh the list and try again.',
      failed: ['chart-2'],
    },
    ['chart-3', 'chart-2'],
  ]);
});

it('names a removed chart whose removal it could not check and still tells this tab about the rest', async () => {
  const store = createMemoryStore();
  await seed(store, ['Spending', 'Enrollment']);
  for (const id of ['chart-1', 'chart-2']) await store.delete(id, 300);
  const selected = await store.list({ includeDeleted: true });
  const getMeta = store.getMeta.bind(store);
  vi.spyOn(store, 'getMeta').mockImplementation((id) =>
    id === 'chart-1' ? Promise.reject(new StoreUnavailableError('Offline.')) : getMeta(id),
  );
  const heard: string[] = [];
  onTestFinished(onLibraryChange((id) => heard.push(id)));
  const removed = await actOnCharts(store, location, selected, { kind: 'purge' });
  expect([removed, heard]).toEqual([
    {
      message:
        'Removed 1 of 2 charts for good. Spending: Chart storage is not working. Reload the page and try again.',
      failed: ['chart-1'],
    },
    ['chart-2'],
  ]);
});
