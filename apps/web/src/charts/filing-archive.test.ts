/** The library applies actions to every matched chart even when rows are off screen. */
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';

const location = { kind: 'browser' } as const;
it('backs up project assignments by archive entry and restores them onto fresh chart ids', async () => {
  const { backupZips } = await import('./backup');
  const { importProjectFiles } = await import('./import-projects');
  const source = createMemoryStore();
  const p = await source.projects.create({ name: 'Schools', note: 'Due Friday' });
  const first = chartFixture('chart-1234', { title: 'Revenue' });
  const other = chartFixture(
    'chart-1235',
    { title: 'Revenue' },
    first.body.replace('Rounded example data', 'Revised sales totals'),
  );
  const [bytes] = backupZips(
    [{ ...first, meta: { ...first.meta, projectId: p.id } }, other],
    [],
    [p],
  );
  const store = createMemoryStore();
  const result = await importProjectFiles(store, [{ name: 'backup.zip', bytes }], 500, location);
  const [project] = await store.projects.list();
  const restored = (await store.list()).map((c) => [c.search?.notes, c.projectId ?? null]).sort();
  expect([result.failed, await store.projects.list(), restored]).toEqual([
    [],
    [{ ...p, id: project?.id, createdAt: project?.createdAt }],
    [
      ['Revised sales totals; fiscal-year reporting periods differ.', null],
      ['Rounded example data; fiscal-year reporting periods differ.', project?.id],
    ],
  ]);
});
