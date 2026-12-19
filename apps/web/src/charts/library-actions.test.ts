import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { EXAMPLES_ID } from '@openstudio/library/projects';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, it, onTestFinished, vi } from 'vitest';
import {
  createChart,
  deleteChart,
  dismissRecentLibraryAddition,
  duplicateChart,
  readChartTitle,
  readRecentLibraryAddition,
  renameChart,
  reportLibraryImport,
  restoreChart,
} from './library-actions';
import { onLibraryChange } from './library-events';

function chartTitled(title: string | { text: string; offset: { dx: number } }) {
  return newProject({ ...revenueSpec, chrome: { ...revenueSpec.chrome, title } });
}

/** A record as the editor saves it, with the metadata the project gives. */
function savedRecord(title: Parameters<typeof chartTitled>[0]) {
  const project = chartTitled(title);
  return { meta: recordFor(project, null, 100), body: serializeProject(project) };
}

it('creates a new record for a project and persists its serialized body', async () => {
  const store = createMemoryStore();
  const project = titledChart('My chart');
  const meta = await createChart(store, project, 200, { kind: 'browser' });
  expect(meta).toMatchObject({ title: 'My chart', formatVersion: 2, revision: 1, createdAt: 200 });
  expect(await store.list()).toEqual([meta]);
  expect(await store.get(meta.id)).toEqual({ meta, body: serializeProject(project) });
});

it('duplicates a chart under a new id with the same project, leaving the original untouched', async () => {
  const store = createMemoryStore();
  const record = chartFixture();
  const meta = await store.put(record);
  const copy = await duplicateChart(store, meta.id, 200, { kind: 'browser' });
  expect(copy).toMatchObject({ title: 'Revenue', revision: 1, createdAt: 200, updatedAt: 200 });
  expect(copy.id).not.toBe(meta.id);
  expect(await store.get(meta.id)).toEqual({ meta, body: record.body });
  expect(await store.get(copy.id)).toEqual({ meta: copy, body: record.body });
  expect(await store.list()).toEqual([copy, meta]);
});

it.each([
  ['a blank title', ''],
  ['a title with its own placement', { text: 'Revenue', offset: { dx: 4 } }],
] as const)('a duplicate keeps %s exactly as the author wrote it', async (_, title) => {
  const store = createMemoryStore();
  const record = savedRecord(title);
  const original = await store.put(record);
  const copy = await duplicateChart(store, original.id, 200, { kind: 'browser' });
  expect(copy.title).toBe(original.title);
  expect(await store.get(copy.id)).toEqual({ meta: copy, body: record.body });
  expect(parseProject(record.body).spec.chrome?.title).toEqual(title);
});

it('a duplicate is the store’s just-duplicated chart until dismissed, and no other store’s', async () => {
  const store = createMemoryStore();
  const other = createMemoryStore();
  const meta = await store.put(chartFixture());
  await other.put(chartFixture());
  expect(readRecentLibraryAddition(store)).toBeNull();
  const copy = await duplicateChart(store, meta.id, 200, { kind: 'browser' });
  expect(readRecentLibraryAddition(store)).toEqual({ kind: 'duplicated', ids: [copy.id] });
  expect(readRecentLibraryAddition(other)).toBeNull();
  dismissRecentLibraryAddition(store);
  expect(readRecentLibraryAddition(store)).toBeNull();
});

it('an import replaces the just-duplicated chart, and an import that creates nothing clears it', async () => {
  const store = createMemoryStore();
  const meta = await store.put(chartFixture());
  await duplicateChart(store, meta.id, 200, { kind: 'browser' });
  reportLibraryImport(store, ['imported-1', 'imported-2']);
  expect(readRecentLibraryAddition(store)).toEqual({
    kind: 'imported',
    ids: ['imported-1', 'imported-2'],
  });
  reportLibraryImport(store, []);
  expect(readRecentLibraryAddition(store)).toBeNull();
});

it('a failed duplicate keeps the earlier just-added charts', async () => {
  const store = createMemoryStore();
  reportLibraryImport(store, ['imported-1']);
  await expect(duplicateChart(store, 'missing', 200, { kind: 'browser' })).rejects.toThrow();
  expect(readRecentLibraryAddition(store)).toEqual({ kind: 'imported', ids: ['imported-1'] });
});

it('reads the title the author wrote, blank for an untitled chart the library lists by a fallback', async () => {
  const store = createMemoryStore();
  const blank = await store.put(savedRecord(''));
  const placed = await store.put(savedRecord({ text: 'Moved', offset: { dx: 4 } }));
  expect(blank.title).toBe('Untitled chart');
  expect(await readChartTitle(store, blank.id)).toBe('');
  expect(await readChartTitle(store, placed.id)).toBe('Moved');
});

it('renames through document.rename and preserves the other title properties and the project', async () => {
  const store = createMemoryStore();
  // Authored object title tests preserving its offset through rename and serialization.
  const project = newProject({
    ...revenueSpec,
    chrome: { ...revenueSpec.chrome, title: { text: 'Revenue', offset: { dx: 4 } } },
  });
  const original = await store.put(chartFixture('chart-1', {}, serializeProject(project)));
  const result = applyOperation(
    project,
    { name: 'document.rename', input: { title: 'Updated' } },
    { now: () => 200, newId: () => 'new-id' },
  );
  if (!result.ok) throw new Error(result.message);
  const renamed = await renameChart(store, original.id, 'Updated', 200, { kind: 'browser' });
  expect(renamed).toMatchObject({ id: original.id, title: 'Updated', revision: 2 });
  expect(await store.get(original.id)).toEqual({
    meta: renamed,
    body: serializeProject(result.project),
  });
  expect(result.project.spec.chrome?.title).toEqual({ text: 'Updated', offset: { dx: 4 } });
});

it.each(['rename', 'duplicate'] as const)(
  'refuses to %s a damaged chart and keeps its bytes intact',
  async (action) => {
    const store = createMemoryStore();
    const raw = '  { broken original text\n';
    const meta = await store.put(
      chartFixture('broken', { status: 'damaged', formatVersion: null }, raw),
    );
    const attempted =
      action === 'rename'
        ? renameChart(store, meta.id, 'New name', 200, { kind: 'browser' })
        : duplicateChart(store, meta.id, 200, { kind: 'browser' });
    await expect(attempted).rejects.toThrow(/damaged|cannot be opened/i);
    expect(await store.list()).toEqual([meta]);
    expect(await store.get(meta.id)).toEqual({ meta, body: raw });
  },
);

it('hides a deleted chart and brings it back intact when restored', async () => {
  const store = createMemoryStore();
  const record = chartFixture();
  const meta = await store.put(record);
  await deleteChart(store, meta.id, 200, { kind: 'browser' });
  expect(await store.list()).toEqual([]);
  expect(await store.get(meta.id)).toMatchObject({ meta: { deletedAt: 200 }, body: record.body });
  await restoreChart(store, meta.id, { kind: 'browser' });
  expect(await store.list()).toMatchObject([{ id: meta.id, title: meta.title }]);
  expect(await store.get(meta.id)).toMatchObject({ body: record.body });
});

it('gives a new chart its drawn thumbnail and a duplicate the original’s', async () => {
  const store = createMemoryStore();
  const created = await createChart(store, titledChart('Drawn chart'), 200, { kind: 'browser' });
  expect(created.thumbnail).toEqual(expect.stringContaining('<svg'));
  expect((await store.get(created.id))?.meta.thumbnail).toBe(created.thumbnail);

  const thumbnail = '<svg data-chart="original"></svg>';
  const original = await store.put(chartFixture('original', { title: 'Original', thumbnail }));
  const copy = await duplicateChart(store, original.id, 300, { kind: 'browser' });
  expect(copy).toMatchObject({ title: 'Original', thumbnail });
  expect((await store.get(copy.id))?.meta.thumbnail).toBe(thumbnail);
});

it('reports a rename and a delete as done when telling other tabs fails', async () => {
  const blocked = new Error('BroadcastChannel is blocked here.');
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      constructor() {
        throw blocked;
      }
    },
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());

  const store = createMemoryStore();
  const meta = await store.put(chartFixture());
  await expect(
    renameChart(store, meta.id, 'Renamed quietly', 200, { kind: 'browser' }),
  ).resolves.toMatchObject({
    title: 'Renamed quietly',
    revision: 2,
  });
  await expect(deleteChart(store, meta.id, 300, { kind: 'browser' })).resolves.toBeUndefined();
  expect(await store.get(meta.id)).toMatchObject({
    meta: { title: 'Renamed quietly', deletedAt: 300, revision: 3 },
  });
  expect(warn.mock.calls).toEqual([
    ['Could not announce the library change.', blocked],
    ['Could not announce the library change.', blocked],
  ]);
});

it('writes the project theme reference into chart metadata and clears stale references on rename', async () => {
  // Authored own theme has no built-in ref; clearing project.theme must remove stale metadata.
  const project = newProject({ ...revenueSpec, theme: { fonts: { family: 'Georgia' } } });
  project.theme = { ref: { id: 'herald', name: 'Herald' } };
  const meta = recordFor(project, null, 100);
  expect(meta.themeId).toBe('herald');
  project.theme = {};
  const store = createMemoryStore();
  await store.put({ meta, body: serializeProject(project) });
  const renamed = await renameChart(store, meta.id, 'Renamed', 200, { kind: 'browser' });
  expect(renamed).toHaveProperty('themeId', undefined);
  expect((await store.get(meta.id))?.meta).toHaveProperty('themeId', undefined);
});

it.each([
  ['an archived project', 'archived', 'Unarchive this project before moving charts into it.'],
  ['a project that no longer exists', 'missing', 'This project no longer exists.'],
  ['a destination that is not a project id', 7, 'Choose a project for the charts.'],
] as const)(
  'refuses to create a chart in %s and saves nothing',
  async (_, destination, message) => {
    const store = createMemoryStore();
    const archived = await store.projects.create({ name: 'Done' });
    await store.projects.update(archived.id, { archived: true });
    const projectId = destination === 'archived' ? archived.id : (destination as string);
    await expect(
      createChart(store, titledChart('Enrollment'), 100, { kind: 'browser' }, projectId),
    ).rejects.toThrow(message);
    expect(await store.list()).toEqual([]);
  },
);

it('creates a copy of a sample under Examples', async () => {
  const store = createMemoryStore();
  const meta = await createChart(
    store,
    titledChart('Revenue'),
    100,
    { kind: 'browser' },
    EXAMPLES_ID,
  );
  expect([meta.projectId, await store.list()]).toEqual([EXAMPLES_ID, [meta]]);
});

it.each([
  ['an active project keeps that filing', 'active', true],
  ['an archived project is in no project', 'archived', false],
  ['an example is in no project', 'example', false],
] as const)('a duplicate of a chart in %s', async (_, place, keepsFiling) => {
  const store = createMemoryStore();
  const p = await store.projects.create({ name: 'Schools' });
  const original = await store.put(chartFixture());
  await store.projects.move(original.id, place === 'example' ? EXAMPLES_ID : p.id);
  if (place === 'archived') await store.projects.update(p.id, { archived: true });
  const copy = await duplicateChart(store, original.id, 200, { kind: 'browser' });
  expect([copy.projectId, await store.getMeta(copy.id)]).toEqual([
    keepsFiling ? p.id : undefined,
    copy,
  ]);
});

it('identifies the saved chart if its destination disappears after the save', async () => {
  const store = createMemoryStore();
  const project = await store.projects.create({ name: 'Budget' });
  const removed = Promise.withResolvers<string>();
  onTestFinished(onLibraryChange(() => removed.resolve(store.projects.remove(project.id))));
  const saved = createChart(store, titledChart('Spending'), 100, { kind: 'browser' }, project.id);
  await expect(saved).rejects.toMatchObject({
    chartId: expect.any(String),
    message: '“Spending” was saved. Check its project in All charts before making another copy.',
  });
  await removed.promise;
  const [chart] = await store.list();
  await expect(saved).rejects.toMatchObject({ chartId: chart.id });
  expect([chart.title, chart.projectId]).toEqual(['Spending', undefined]);
});
