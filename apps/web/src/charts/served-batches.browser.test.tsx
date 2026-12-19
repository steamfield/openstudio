/** A real served store with a single failed HTTP request during a multi-step library action. */
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { unzipSync } from 'fflate';
import { HttpResponse, http } from 'msw';
import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../store/open-store';
import { localServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { STUDIO_V1 } from '../test/network/studio-server';
import { backupSelection } from './backup';
import { actOnCharts } from './bulk-actions';
import { onLibraryChange } from './library-events';
import { deleteLibraryProject } from './project-actions';

async function workspace() {
  await localServer();
  const { store, location } = await openStore();
  const a = await store.put(chartFixture('aaaa1111', { title: 'Enrollment', updatedAt: 10 }));
  const b = await store.put(chartFixture('bbbb2222', { title: 'Spending', updatedAt: 20 }));
  return { store, location, a, b };
}

async function removeSchools(trash: boolean) {
  const { store, location, a, b } = await workspace();
  const project = await store.projects.create({ name: 'Schools' });
  await store.projects.move(a.id, project.id);
  await store.projects.move(b.id, project.id);
  const deletion = await deleteLibraryProject(store, location, project, trash);
  return { store, project, deletion };
}

test('Undo reports every chart left out if refiling loses the connection after restoring the project', async () => {
  const { store, project, deletion } = await removeSchools(false);
  network.use(http.get(`${STUDIO_V1}/projects`, () => HttpResponse.error(), { once: true }));
  const undone = await deletion.undo?.();
  expect([
    undone,
    await store.projects.list(),
    (await store.list()).map((c) => [c.id, c.projectId]).sort(),
  ]).toEqual([
    {
      message:
        'Restored Schools with 0 of 2 charts. Spending, Enrollment: OpenStudio on this computer stopped. Start it again, then try again.',
      failed: ['bbbb2222', 'aaaa1111'],
    },
    [project],
    [
      ['aaaa1111', undefined],
      ['bbbb2222', undefined],
    ],
  ]);
});

test('Undo counts only the charts it refiled and took out of Trash', async () => {
  const { store, project, deletion } = await removeSchools(true);
  network.use(http.post(`${STUDIO_V1}/charts/aaaa1111/restore`, () => HttpResponse.error()));
  const undone = await deletion.undo?.();
  expect([
    undone,
    (await store.list({ includeDeleted: true }))
      .map((c) => [c.id, c.deletedAt !== undefined, c.projectId])
      .sort(),
  ]).toEqual([
    {
      message:
        'Restored Schools with 1 of 2 charts. Enrollment: OpenStudio on this computer stopped. Start it again, then try again.',
      failed: ['aaaa1111'],
    },
    [
      ['aaaa1111', true, project.id],
      ['bbbb2222', false, project.id],
    ],
  ]);
});

test('a failed purge check names the unchecked chart and still announces confirmed removals', async () => {
  const { store, location, a, b } = await workspace();
  for (const chart of [a, b]) await store.delete(chart.id, Date.now());
  const selected = await store.list({ includeDeleted: true });
  network.use(http.get(`${STUDIO_V1}/charts/aaaa1111/meta`, () => HttpResponse.error()));
  const heard: string[] = [];
  onTestFinished(onLibraryChange((id) => heard.push(id)));
  const result = await actOnCharts(store, location, selected, { kind: 'purge' });
  expect([result, heard, await store.list({ includeDeleted: true })]).toEqual([
    {
      message:
        'Removed 1 of 2 charts for good. Enrollment: OpenStudio on this computer stopped. Start it again, then try again.',
      failed: ['aaaa1111'],
    },
    ['bbbb2222'],
    [],
  ]);
});

test('an unfiled chart can be downloaded when the project list is unavailable', async () => {
  const { store, a } = await workspace();
  network.use(http.get(`${STUDIO_V1}/projects`, () => HttpResponse.error()));
  const { archives, missing } = await backupSelection(store, [a]);
  expect([missing, archives.map((part) => Object.keys(unzipSync(part)))]).toEqual([
    [],
    [['enrollment-aaaa1111.studio.json']],
  ]);
});
