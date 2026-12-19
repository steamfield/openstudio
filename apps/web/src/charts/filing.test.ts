/** The library applies actions to every matched chart even when rows are off screen. */
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';
import { actOnCharts } from './bulk-actions';
import { createChart } from './library-actions';
import { createLibraryProject, deleteLibraryProject } from './project-actions';

const location = { kind: 'browser' } as const;

it('creates a chart inside its project at revision one', async () => {
  const store = createMemoryStore();
  const p = await store.projects.create({ name: 'Schools' });
  const meta = await createChart(store, titledChart('Enrollment'), 100, location, p.id);
  expect([meta.projectId, meta.revision, await store.list()]).toEqual([p.id, 1, [meta]]);
});

it('moves a selection from different projects and undoes only its successes', async () => {
  const store = createMemoryStore();
  const p = await store.projects.create({ name: 'Schools' });
  const next = await store.projects.create({ name: 'Budgets' });
  await store.put(chartFixture('a', { title: 'Spending', updatedAt: 200 }));
  const b = await store.put(chartFixture('b', { title: 'Enrollment' }));
  await store.projects.move('a', p.id);
  const before = await store.list();
  const missing = chartFixture('c', { title: 'Missing' }).meta;
  const moved = await actOnCharts(store, location, [...before, missing], {
    kind: 'move',
    projectId: next.id,
  });
  expect([moved.failed, await store.list()]).toEqual([
    ['c'],
    [
      { ...before[0], projectId: next.id },
      { ...b, projectId: next.id },
    ],
  ]);
  const undone = await moved.undo?.();
  expect([undone?.failed, await store.list()]).toEqual([[], before]);
});

it('removes the group without editing its charts and restores their filing on Undo', async () => {
  const store = createMemoryStore();
  const p = await createLibraryProject(store, location, { name: 'Schools', note: 'Due Friday' });
  const meta = await store.put(chartFixture());
  await store.projects.move(meta.id, p.id);
  const deletion = await deleteLibraryProject(store, location, p, false);
  expect([await store.projects.list(), await store.list()]).toEqual([[], [meta]]);
  await deletion.undo?.();
  expect([await store.projects.list(), await store.list()]).toEqual([
    [p],
    [{ ...meta, projectId: p.id }],
  ]);
});
