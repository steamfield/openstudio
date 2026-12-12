/** Verifies how a session follows revisions written outside it. */
import { serializeProject } from '@openstudio/core/project';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createChartSession } from './chart-session';
import { id, readyChart } from './chart-session.test-support';
import { announceLibraryChange } from './library-events';

it('holds only outside revisions, adopts the reloaded revision, and ignores own and already-held events', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    { kind: 'folder', path: '/charts' },
  );
  const reloaded: unknown[] = [];
  onTestFinished(
    session.followChanges({
      hasUnsavedEdits: () => false,
      reload: (project) => {
        reloaded.push(project);
        return true;
      },
    }),
  );
  const own = titledChart('Saved in this session');
  expect(await session.save(own)).toMatchObject({ status: 'saved', meta: { revision: 2 } });
  announceLibraryChange(id, 1);
  announceLibraryChange(id, 2);
  const outside = titledChart('Saved outside this session');
  const other = createChartSession(
    store,
    { ...opened, revision: 2, project: own },
    { now: () => 300, thumbnail: () => null },
    { kind: 'folder', path: '/charts' },
  );
  expect(await other.save(outside)).toMatchObject({ status: 'saved', meta: { revision: 3 } });
  await vi.waitFor(() => expect(reloaded).toEqual([outside]));
  const next = titledChart('Saved after following the outside revision');
  const saved = await session.save(next);
  expect(saved).toMatchObject({ status: 'saved', meta: { revision: 4 } });
  expect(await store.get(id)).toEqual({
    meta: saved.status === 'saved' && saved.meta,
    body: serializeProject(next),
  });
  expect(reloaded).toEqual([outside]);
});

it('checks for a write made between opening and subscribing, then saves against that revision', async () => {
  const { store, opened } = await readyChart();
  const outside = titledChart('Written before subscribing');
  const meta = await store.put(
    chartFixture(id, { title: 'Written before subscribing' }, serializeProject(outside)),
  );
  const session = createChartSession(
    store,
    opened,
    { now: () => 300, thumbnail: () => null },
    { kind: 'folder', path: '/charts' },
  );
  const reloaded = Promise.withResolvers<unknown>();
  onTestFinished(
    session.followChanges({
      hasUnsavedEdits: () => false,
      reload(project) {
        reloaded.resolve(project);
        return true;
      },
    }),
  );
  expect(await reloaded.promise).toEqual(outside);
  const next = titledChart('Edited after subscribing');
  const saved = await session.save(next);
  expect(saved).toMatchObject({ status: 'saved', meta: { revision: meta.revision + 1 } });
  expect(await store.get(id)).toEqual({
    meta: saved.status === 'saved' && saved.meta,
    body: serializeProject(next),
  });
});

it('does not adopt an outside revision when the editor refuses to apply its project', async () => {
  const { store, opened } = await readyChart();
  const outside = titledChart('Outside refused by a raced editor edit');
  const current = await store.put(chartFixture(id, {}, serializeProject(outside)));
  const before = await store.get(id);
  const session = createChartSession(
    store,
    opened,
    { now: () => 300, thumbnail: () => null },
    { kind: 'folder', path: '/charts' },
  );
  const attempted = Promise.withResolvers<void>();
  onTestFinished(
    session.followChanges({
      hasUnsavedEdits: () => false,
      reload() {
        attempted.resolve();
        return false;
      },
    }),
  );
  await attempted.promise;
  expect(await session.save(titledChart('The raced editor edit'))).toEqual({
    status: 'conflict',
    current,
  });
  expect(await store.get(id)).toEqual(before);
});

it('adopts an already-landed identical project without making another revision', async () => {
  const { store, opened } = await readyChart();
  const project = titledChart('Landed before its response was lost');
  const current = await store.put(chartFixture(id, {}, serializeProject(project)));
  const before = await store.get(id);
  const session = createChartSession(
    store,
    opened,
    { now: () => 300, thumbnail: () => null },
    { kind: 'folder', path: '/charts' },
  );
  expect(await session.save(project)).toEqual({ status: 'saved', meta: current });
  expect(await store.get(id)).toEqual(before);
  const next = titledChart('The next complete edit');
  const saved = await session.save(next);
  expect(saved).toMatchObject({ status: 'saved', meta: { revision: current.revision + 1 } });
  expect(await store.get(id)).toEqual({
    meta: saved.status === 'saved' && saved.meta,
    body: serializeProject(next),
  });
});
