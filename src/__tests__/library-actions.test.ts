import { expect, it } from 'vitest';
import {
  createChart,
  deleteChart,
  duplicateChart,
  renameChart,
  restoreChart,
} from '../charts/library-actions';
import { applyOperation } from '../core/operations/apply';
import { newProject, parseProject, serializeProject } from '../core/project';
import { revenueSpec } from '../patterns';
import { createMemoryStore } from '../store/memory-store';
import { chartFixture, titledChart } from '../test/chart-fixtures';

it('creates a new record for a project and persists its serialized body', async () => {
  const store = createMemoryStore();
  const project = titledChart('My chart');
  const meta = await createChart(store, project, 200);
  expect(meta).toMatchObject({ title: 'My chart', formatVersion: 2, revision: 1, createdAt: 200 });
  expect(await store.list()).toEqual([meta]);
  expect(await store.get(meta.id)).toEqual({ meta, body: serializeProject(project) });
});

it('duplicates a chart under a new id without advancing the original’s revision', async () => {
  const store = createMemoryStore();
  const record = chartFixture();
  const meta = await store.put(record);
  const copy = await duplicateChart(store, meta.id, 200);
  expect(copy).toMatchObject({ title: 'Copy of Revenue', revision: 1, createdAt: 200 });
  expect(copy.id).not.toBe(meta.id);
  expect(await store.get(meta.id)).toEqual({ meta, body: record.body });
  const savedCopy = await store.get(copy.id);
  expect(savedCopy?.meta).toEqual(copy);
  expect(parseProject(savedCopy!.body).spec).toEqual({
    ...parseProject(record.body).spec,
    chrome: { ...parseProject(record.body).spec.chrome, title: copy.title },
  });
});

it('renames through document.rename and preserves the other title properties and the project', async () => {
  const store = createMemoryStore();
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
  const renamed = await renameChart(store, original.id, 'Updated', 200);
  expect(renamed).toMatchObject({ id: original.id, title: 'Updated', revision: 2 });
  expect(await store.get(original.id)).toEqual({
    meta: renamed,
    body: serializeProject(result.project),
  });
  expect(result.project.spec.chrome?.title).toEqual({ text: 'Updated', offset: { dx: 4 } });
});

it.each([
  'rename',
  'duplicate',
] as const)('refuses to %s a damaged chart and keeps its bytes intact', async (action) => {
  const store = createMemoryStore();
  const raw = '  { broken original text\n';
  const meta = await store.put(
    chartFixture('broken', { status: 'damaged', formatVersion: null }, raw),
  );
  const attempted =
    action === 'rename'
      ? renameChart(store, meta.id, 'New name', 200)
      : duplicateChart(store, meta.id, 200);
  await expect(attempted).rejects.toThrow(/damaged|cannot be opened/i);
  expect(await store.list()).toEqual([meta]);
  expect(await store.get(meta.id)).toEqual({ meta, body: raw });
});

it('hides a deleted chart and brings it back intact when restored', async () => {
  const store = createMemoryStore();
  const record = chartFixture();
  const meta = await store.put(record);
  await deleteChart(store, meta.id, 200);
  expect(await store.list()).toEqual([]);
  expect(await store.get(meta.id)).toMatchObject({ meta: { deletedAt: 200 }, body: record.body });
  await restoreChart(store, meta.id);
  expect(await store.list()).toMatchObject([{ id: meta.id, title: meta.title }]);
  expect(await store.get(meta.id)).toMatchObject({ body: record.body });
});
