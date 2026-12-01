import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { openStore } from '../store/open-store';
import { openThemeStore } from '../store/open-theme-store';
import { LEGACY_DRAFT_KEY, LIBRARY_MARKER_KEY, legacyStorage } from '../test/legacy-storage';
import { bootstrapLibrary } from './bootstrap';

const day = 24 * 60 * 60 * 1000;
const now = 45 * day;

function setup(entries?: Record<string, string>) {
  const store = createMemoryStore();
  const storage = legacyStorage(entries);
  return {
    store,
    storage,
    deps: {
      openStore: async (): ReturnType<typeof openStore> => ({
        store,
        unavailableReason: null,
        location: { kind: 'browser' },
      }),
      storage,
      now: () => now,
    },
  };
}

it('seeds the revenue project only once in an empty library', async () => {
  const { store, storage, deps } = setup();
  expect((await bootstrapLibrary(deps)).store).toBe(store);
  const charts = await store.list();
  expect(charts).toMatchObject([{ title: 'Amazon pulls away from its peers', revision: 1 }]);
  expect((await store.get(charts[0].id))?.body).toBe(serializeProject(newProject(revenueSpec)));
  expect(JSON.parse(storage.getItem(LIBRARY_MARKER_KEY) ?? '{}')).toMatchObject({ seeded: true });
  await bootstrapLibrary(deps);
  expect(await store.list()).toEqual(charts);
});

it('migrates the old draft before deciding whether to seed the sample', async () => {
  const { store, deps } = setup({ [LEGACY_DRAFT_KEY]: v1Fixture('line').text });
  await bootstrapLibrary(deps);
  expect(await store.list()).toMatchObject([{ id: 'legacy-draft', formatVersion: 2 }]);
});

it('does not reseed when the first-run sample was deleted', async () => {
  const { store, deps } = setup();
  await bootstrapLibrary(deps);
  const [sample] = await store.list();
  await store.delete(sample.id, now);
  await bootstrapLibrary(deps);
  expect(await store.list()).toEqual([]);
  expect(await store.list({ includeDeleted: true })).toMatchObject([
    { id: sample.id, deletedAt: now },
  ]);
});

it('purges only charts deleted more than 30 days ago on boot', async () => {
  const { store, deps } = setup({ [LIBRARY_MARKER_KEY]: JSON.stringify({ seeded: true }) });
  const old = await store.put(chartFixture('old'));
  await store.delete(old.id, now - 30 * day - 1);
  const cutoff = await store.put(chartFixture('cutoff'));
  await store.delete(cutoff.id, now - 30 * day);
  await store.put(chartFixture('live'));
  await bootstrapLibrary(deps);
  expect((await store.list({ includeDeleted: true })).map(({ id }) => id).sort()).toEqual([
    'cutoff',
    'live',
  ]);
  expect(await store.get('old')).toBeNull();
});

it('exposes a draft that could not be moved and logs it once with its cause', async () => {
  const { storage, deps } = setup({ [LEGACY_DRAFT_KEY]: v1Fixture('line').text });
  const denied = new DOMException('Denied', 'SecurityError');
  vi.spyOn(storage, 'setItem').mockImplementation(() => {
    throw denied;
  });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

  const library = await bootstrapLibrary(deps);

  const problem = 'This browser could not migrate its saved drafts. Denied';
  expect(library.migrationProblem).toBe(problem);
  expect(warn.mock.calls).toEqual([[problem, denied]]);
  warn.mockRestore();
});

it('reports no migration problem when the draft moves cleanly', async () => {
  const { deps } = setup({ [LEGACY_DRAFT_KEY]: v1Fixture('line').text });
  expect((await bootstrapLibrary(deps)).migrationProblem).toBeNull();
});

it('exposes the independently opened theme store beside charts', async () => {
  const factory = new IDBFactory();
  const library = await bootstrapLibrary({
    openStore: () => openStore(factory),
    openThemeStore: () => openThemeStore(factory),
    storage: legacyStorage(),
  });
  expect(library.store.kind).toBe('indexeddb');
  expect(library.themes.kind).toBe('indexeddb');
  expect(library.themesUnavailableReason).toBeNull();
  await library.themes.setDefaultId('wire');
  expect(await (await openThemeStore(factory)).themes.getDefaultId()).toBe('wire');
});
