/** Exercises startup maintenance and location-specific theme storage. */
import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { newChartMeta } from '@openstudio/library/chart-record';
import { createHttpStore } from '@openstudio/library/http-store';
import { createHttpThemeStore } from '@openstudio/library/http-theme-store';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { network } from '@openstudio/test-network/node';
import { logRequests } from '@openstudio/test-network/request-log';
import 'fake-indexeddb/auto';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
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

it('a fresh install starts with no charts and records the first-run marker', async () => {
  const { store, storage, deps } = setup();
  expect((await bootstrapLibrary(deps)).store).toBe(store);
  expect(await store.list({ includeDeleted: true })).toEqual([]);
  expect(JSON.parse(storage.getItem(LIBRARY_MARKER_KEY) ?? '{}')).toMatchObject({ seeded: true });
  await bootstrapLibrary(deps);
  expect(await store.list({ includeDeleted: true })).toEqual([]);
});

it('migrates the old draft and adds no other chart', async () => {
  const { store, deps } = setup({ [LEGACY_DRAFT_KEY]: v1Fixture('line').text });
  await bootstrapLibrary(deps);
  expect(await store.list({ includeDeleted: true })).toMatchObject([
    { id: 'legacy-draft', formatVersion: 2 },
  ]);
});

it('keeps the revenue sample an earlier version seeded, with the author’s edits', async () => {
  const { store, deps } = setup({ [LIBRARY_MARKER_KEY]: JSON.stringify({ seeded: true }) });
  const edited = newProject(structuredClone(revenueSpec));
  edited.spec.chrome = { ...edited.spec.chrome, title: 'Revenue, as I edited it' };
  const meta = await store.put(
    {
      meta: { ...newChartMeta(edited, now - day), id: 'revenue-sample' },
      body: serializeProject(edited),
    },
    { expectedRevision: null },
  );
  await bootstrapLibrary(deps);
  expect(await store.list({ includeDeleted: true })).toEqual([meta]);
  expect(await store.get('revenue-sample')).toEqual({ meta, body: serializeProject(edited) });
});

it('a temporary store starts empty and leaves the browser marker unwritten', async () => {
  const { store, storage, deps } = setup();
  await bootstrapLibrary({
    ...deps,
    openStore: async () => ({
      store,
      unavailableReason: 'This browser is not saving charts.',
      location: { kind: 'browser' },
    }),
  });
  expect(await store.list({ includeDeleted: true })).toEqual([]);
  expect(storage.getItem(LIBRARY_MARKER_KEY)).toBeNull();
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

it('opens server themes over HTTP without opening this browser theme library', async () => {
  const token = { currentToken: () => 'csrf', refreshToken: async () => null };
  const store = createMemoryStore();
  const opened = {
    store,
    location: { kind: 'server', host: 'desk.example.org' },
    token,
    unavailableReason: null,
  } satisfies Awaited<ReturnType<typeof openStore>>;
  vi.stubGlobal('location', { origin: 'https://desk.example.org' });
  vi.stubGlobal('document', {
    querySelector: () => ({
      content: JSON.stringify({
        token: 'csrf',
        folder: 'desk.example.org',
        version: '1',
        mode: 'accounts',
      }),
    }),
  });
  try {
    const result = await bootstrapLibrary({
      openStore: async () => opened,
      openThemeStore: async () => {
        throw new Error('Browser themes must not open.');
      },
      createHttpThemeStore: (base, options) => {
        expect([base, options.token]).toEqual(['https://desk.example.org', token]);
        return createHttpThemeStore(base, options);
      },
    });
    expect(result).toEqual({
      ...opened,
      themes: {
        kind: 'http',
        list: expect.any(Function),
        get: expect.any(Function),
        put: expect.any(Function),
        delete: expect.any(Function),
        getDefaultId: expect.any(Function),
        setDefaultId: expect.any(Function),
        putAsset: expect.any(Function),
        getAsset: expect.any(Function),
      },
      themesUnavailableReason: null,
      migrationProblem: null,
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('keeps browser themes for a folder even when its chart store has a token', async () => {
  const factory = new IDBFactory();
  vi.stubGlobal('document', {
    querySelector: () => ({
      content: JSON.stringify({ token: 'csrf', folder: '/charts', version: '1' }),
    }),
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const opened = {
    store: createMemoryStore(),
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'csrf', refreshToken: async () => null },
    unavailableReason: null,
  } satisfies Awaited<ReturnType<typeof openStore>>;
  const themes = await openThemeStore(factory);
  const result = await bootstrapLibrary({
    openStore: async () => opened,
    openThemeStore: async () => themes,
  });
  expect(result).toEqual({ ...opened, ...themes, migrationProblem: null });
  expect(result.themes.kind).toBe('indexeddb');
});

/** Covers startup maintenance at the served-store boundary. */
describe('bootstrap against a served store', () => {
  it('server bootstrap skips migration, seeding and client purge', async () => {
    network.use(
      http.all('https://studio.example.org/*', () =>
        HttpResponse.json({ charts: [], misnamed: [], purged: 0 }),
      ),
    );
    const log = logRequests(network, (url) => url.origin === 'https://studio.example.org');
    const store = createHttpStore('https://studio.example.org', {
      fetch: globalThis.fetch,
      token: { currentToken: () => 'csrf', refreshToken: async () => null },
    });
    const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: chartFixture('legacy').body });
    const opened = {
      store,
      unavailableReason: null,
      location: { kind: 'server', host: 'studio.example.org' },
    } as const;
    const themes = { themes: createMemoryThemeStore(), themesUnavailableReason: null };
    const result = await bootstrapLibrary({
      openStore: async () => opened,
      openThemeStore: async () => themes,
      storage,
      now: () => 90 * 24 * 60 * 60 * 1000,
    });
    expect(result).toEqual({ ...opened, ...themes, migrationProblem: null });
    expect(await log.sent()).toEqual([]);
    expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(chartFixture('legacy').body);
  });
});
