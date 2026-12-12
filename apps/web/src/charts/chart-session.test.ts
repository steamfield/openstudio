/** Verifies chart opening, saving and outside changes. */
import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { recordFor } from '@openstudio/library/chart-record';
import {
  StaleWriteError,
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import { createHttpStore } from '@openstudio/library/http-store';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import type { ChartStore } from '@openstudio/library/types';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createChartSession, type OpenedChart, openChart } from './chart-session';
import type { AgentChange } from './library-events';
import { announceLibraryChange, announceStoreReconnect, onLibraryChange } from './library-events';
import { OUTSIDE_EDIT_UNDO, outsideEditLabel } from './store-words';

const id = 'chart-1';
const deletedMessage = 'This chart was deleted in another tab.';

async function readyChart(store: ChartStore = createMemoryStore()) {
  const project = titledChart('First chart');
  const meta = await store.put(chartFixture(id, { title: 'First chart' }));
  const opened: Extract<OpenedChart, { status: 'ready' }> = {
    status: 'ready',
    id,
    project,
    revision: meta.revision,
  };
  return { store, opened, meta };
}

it('opens a stored chart with its project and current revision, upgrading legacy bodies in memory', async () => {
  const store = createMemoryStore();
  const raw = v1Fixture('line').text;
  const meta = await store.put(chartFixture(id, { formatVersion: 1 }, raw));
  expect(await openChart(store, id)).toEqual({
    status: 'ready',
    id,
    project: parseProject(raw),
    revision: meta.revision,
  });
  expect(await store.get(id)).toEqual({ meta, body: raw });
});

it.each([
  ['an empty file', 'damaged', ''],
  ['a malformed file', 'damaged', '  { original unreadable file\n'],
  [
    'a newer version',
    'newer',
    JSON.stringify({ ...titledChart('Future chart'), version: 4, writtenBy: '3.0.0' }),
  ],
] as const)('returns the original body without opening %s', async (_case, status, body) => {
  const store = createMemoryStore();
  const meta = await store.put(chartFixture(id, {}, body));
  const chart = await openChart(store, id);
  expect(chart).toEqual({
    status,
    id,
    raw: body,
    reason:
      status === 'newer'
        ? 'Saved by OpenStudio 3.0.0. Update this install to open it.'
        : expect.any(String),
  });
  expect(await store.get(id)).toEqual({ meta, body });
});

it('reports a missing chart without creating a record', async () => {
  const store = createMemoryStore();
  expect(await openChart(store, id)).toEqual({ status: 'missing', id });
  expect(await store.list({ includeDeleted: true })).toEqual([]);
});

it('saves the serialized project at the next revision and leaves a damaged neighbor alone', async () => {
  const { store, opened } = await readyChart();
  const raw = '  { damaged original\n';
  const damaged = await store.put(
    chartFixture('broken', { status: 'damaged', formatVersion: null }, raw),
  );
  const session = createChartSession(store, opened, { now: () => 200 }, { kind: 'browser' });
  const project = titledChart('Second title');
  const result = await session.save(project);
  expect(result).toMatchObject({
    status: 'saved',
    meta: { id, revision: 2, updatedAt: 200, title: 'Second title' },
  });
  expect(await store.get(id)).toEqual({
    meta: result.status === 'saved' && result.meta,
    body: serializeProject(project),
  });
  expect(await store.get('broken')).toEqual({ meta: damaged, body: raw });
});

it('autosaves a readable chart without reading its stored body', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(
    {
      ...store,
      async get() {
        throw new Error('Reading a chart body is refused in this test.');
      },
    },
    opened,
    { now: () => 200, thumbnail: () => null },
    { kind: 'browser' },
  );
  const latest = titledChart('Second save');
  expect(await session.save(titledChart('First save'))).toMatchObject({
    status: 'saved',
    meta: { revision: opened.revision + 1 },
  });
  expect(await session.save(latest)).toMatchObject({
    status: 'saved',
    meta: { revision: opened.revision + 2, title: 'Second save' },
  });
  expect((await store.get(id))?.body).toBe(serializeProject(latest));
});

it('reports a concurrent save as conflict and leaves the other tab’s record intact', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened, undefined, { kind: 'browser' });
  const change = chartFixture(id, { title: 'Other tab edit' });
  const current = await store.put(change, { expectedRevision: opened.revision });
  expect(await session.save(titledChart('My edit'))).toEqual({ status: 'conflict', current });
  expect(await store.get(id)).toEqual({ meta: current, body: change.body });
});

it('overwrites a live chart using its latest revision', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened, undefined, { kind: 'browser' });
  const current = await store.put(chartFixture(id, { title: 'Other tab edit' }));
  const kept = titledChart('My edit');
  expect(await session.overwrite(kept)).toMatchObject({
    status: 'saved',
    meta: { revision: current.revision + 1, id, title: 'My edit' },
  });
  expect((await store.get(id))?.body).toBe(serializeProject(kept));
});

it.each([
  'deleted',
  'purged',
] as const)('cannot overwrite a chart that was %s in another tab', async (state) => {
  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened, undefined, { kind: 'browser' });
  await store.delete(id, 200);
  if (state === 'purged') await store.purge(201);
  const before = await store.get(id);
  expect(await session.overwrite(titledChart('My edit'))).toEqual({
    status: 'failed',
    message: deletedMessage,
  });
  expect(await store.get(id)).toEqual(before);
});

it('checks the live revision again when a deletion races the overwrite', async () => {
  const { store, opened } = await readyChart();
  let firstRead = true;
  const session = createChartSession(
    {
      ...store,
      async get(id) {
        const record = await store.get(id);
        if (firstRead) {
          firstRead = false;
          await store.delete(id, 200);
        }
        return record;
      },
    },
    opened,
    undefined,
    { kind: 'browser' },
  );
  expect(await session.overwrite(titledChart('My edit'))).toEqual({
    status: 'failed',
    message: deletedMessage,
  });
  expect(await store.get(id)).toMatchObject({
    meta: { title: 'First chart', deletedAt: 200, revision: opened.revision + 1 },
    body: serializeProject(opened.project),
  });
});

it('treats a stale write without current metadata as a deletion during save', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(
    {
      ...store,
      async put() {
        throw new StaleWriteError('The chart is gone.', null);
      },
    },
    opened,
    undefined,
    { kind: 'browser' },
  );
  expect(await session.save(titledChart('My edit'))).toEqual({
    status: 'failed',
    message: deletedMessage,
  });
});

it('reports full storage and keeps the last saved project', async () => {
  const { store, opened } = await readyChart();
  const before = await store.get(id);
  const session = createChartSession(
    {
      ...store,
      async put() {
        throw new StoreFullError('No space left.');
      },
    },
    opened,
    undefined,
    { kind: 'browser' },
  );
  expect(await session.save(titledChart('My edit'))).toMatchObject({
    status: 'full',
    message: expect.any(String),
  });
  expect(await store.get(id)).toEqual(before);
});

it('runs only the latest of three saves queued behind a write already in flight', async () => {
  const { store, opened } = await readyChart();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let writes = 0;
  const session = createChartSession(
    {
      ...store,
      async put(record, options) {
        if (++writes === 1) {
          entered.resolve();
          await release.promise;
        }
        return store.put(record, options);
      },
    },
    opened,
    undefined,
    { kind: 'browser' },
  );

  const first = session.save(titledChart('First'));
  await Promise.race([
    entered.promise,
    first.then(() => {
      throw new Error('The first save did not write to the store');
    }),
  ]);
  const last = titledChart('Latest');
  const pending = [
    session.save(titledChart('Second')),
    session.save(titledChart('Third')),
    session.save(last),
  ];
  release.resolve();
  await Promise.all([first, ...pending]);
  expect(await store.get(id)).toMatchObject({
    meta: { revision: opened.revision + 2, title: 'Latest' },
    body: serializeProject(last),
  });
});

it('announces the chart id after a save and stays silent on conflicts and failed saves', async () => {
  const heard: string[] = [];
  const stop = onLibraryChange((changedId) => heard.push(changedId));
  onTestFinished(stop);

  const conflictStore = createMemoryStore();
  const conflictMeta = await conflictStore.put(
    chartFixture('conflict-chart', { title: 'Original' }),
  );
  const conflictSession = createChartSession(
    conflictStore,
    {
      status: 'ready',
      id: 'conflict-chart',
      project: titledChart('Original'),
      revision: conflictMeta.revision,
    },
    undefined,
    { kind: 'browser' },
  );
  await conflictStore.put(chartFixture('conflict-chart', { title: 'Other tab' }), {
    expectedRevision: conflictMeta.revision,
  });
  expect(await conflictSession.save(titledChart('Stale edit'))).toMatchObject({
    status: 'conflict',
  });

  const fullStore = createMemoryStore();
  const fullMeta = await fullStore.put(chartFixture('full-chart', { title: 'Full' }));
  const fullSession = createChartSession(
    {
      ...fullStore,
      async put() {
        throw new StoreFullError('No space left.');
      },
    },
    {
      status: 'ready',
      id: 'full-chart',
      project: titledChart('Full'),
      revision: fullMeta.revision,
    },
    undefined,
    { kind: 'browser' },
  );
  expect(await fullSession.save(titledChart('Unsaved'))).toMatchObject({ status: 'full' });

  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened, undefined, { kind: 'browser' });
  expect(await session.save(titledChart('Saved edit'))).toMatchObject({ status: 'saved' });

  await expect.poll(() => heard).toEqual([id]);
});

it('renders a thumbnail only for saves that write to the store', async () => {
  const { store, opened } = await readyChart();
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let writes = 0;
  const thumbnail = vi.fn((spec) => {
    const title = typeof spec.chrome?.title === 'string' ? spec.chrome.title : 'untitled';
    return `<svg data-title="${title}"></svg>`;
  });

  const session = createChartSession(
    {
      ...store,
      async put(record, options) {
        if (++writes === 1) {
          entered.resolve();
          await release.promise;
        }
        return store.put(record, options);
      },
    },
    opened,
    { now: () => 200, thumbnail },
    { kind: 'browser' },
  );

  const first = session.save(titledChart('First'));
  await entered.promise;
  const pending = [
    session.save(titledChart('Skipped 1')),
    session.save(titledChart('Skipped 2')),
    session.save(titledChart('Latest')),
  ];
  release.resolve();
  const results = await Promise.all([first, ...pending]);
  expect(results.at(-1)).toMatchObject({
    status: 'saved',
    meta: { thumbnail: '<svg data-title="Latest"></svg>' },
  });
  expect(thumbnail).toHaveBeenCalledTimes(2);

  await store.put(chartFixture(id, { title: 'Other tab' }));
  expect(await session.save(titledChart('Conflicted'))).toMatchObject({ status: 'conflict' });
  expect(thumbnail).toHaveBeenCalledTimes(2);

  await store.delete(id, 300);
  expect(await session.overwrite(titledChart('Deleted'))).toMatchObject({ status: 'failed' });
  expect(thumbnail).toHaveBeenCalledTimes(2);
});

it('still resolves this save and the next when announcing the change throws', async () => {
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

  const { store, opened } = await readyChart();
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    { kind: 'browser' },
  );
  const first = titledChart('Saved without announcing');
  const second = titledChart('Saved again');

  expect(await session.save(first)).toMatchObject({ status: 'saved' });
  expect(await session.save(second)).toMatchObject({ status: 'saved' });
  expect(await store.get(id)).toMatchObject({ body: serializeProject(second) });
  expect(warn.mock.calls).toEqual([
    ['Could not announce the library change.', blocked],
    ['Could not announce the library change.', blocked],
  ]);
});

it('shows a fixed sentence, not the raw message, when a save fails for an unexpected reason', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const { store, opened } = await readyChart();
  const session = createChartSession(
    {
      ...store,
      async put() {
        throw new TypeError("Cannot read properties of undefined (reading 'length')");
      },
    },
    opened,
    undefined,
    { kind: 'browser' },
  );
  expect(await session.save(titledChart('My edit'))).toEqual({
    status: 'failed',
    message: 'This browser could not save the chart. Try again, or download the project.',
  });
  expect(log).toHaveBeenCalledTimes(1);
});

it('keeps a format refusal’s sentence when a save is refused for size', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened, undefined, { kind: 'browser' });
  const oversize = { ...titledChart('Big'), source: [{ note: 'x'.repeat(20_000_001) }] };
  expect(await session.save(oversize)).toEqual({
    status: 'failed',
    message: 'This project exceeds 20 MB. Reduce the source data before saving.',
  });
});

it.each([
  ['deleted', "This chart's file was deleted or moved."],
  ['full', 'This computer is out of disk space'],
  ['failed', "OpenStudio could not write the chart's file. Try again, or download the project."],
] as const)('uses folder copy for a %s save even over a memory adapter', async (failure, message) => {
  const { store, opened } = await readyChart();
  const before = await store.get(id);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  if (failure === 'deleted') await store.delete(id, 300);
  const session = createChartSession(
    {
      ...store,
      async put() {
        if (failure === 'full') throw new StoreFullError('Private disk details');
        throw new Error('Private write details');
      },
    },
    opened,
    undefined,
    { kind: 'folder', path: '/charts' },
  );
  expect(await session.save(titledChart('Unsaved'))).toEqual({
    status: failure === 'full' ? 'full' : 'failed',
    message,
  });
  expect(await store.get(id)).toEqual(
    failure === 'deleted'
      ? {
          ...before,
          meta: { ...before?.meta, revision: opened.revision + 1, deletedAt: 300 },
        }
      : before,
  );
});

it.each([
  'damaged',
  'newer',
] as const)('keeping the tab may replace a %s folder file only when readable by this version', async (status) => {
  const { store, opened } = await readyChart();
  const raw =
    status === 'damaged'
      ? '{broken'
      : JSON.stringify({ ...titledChart('Future chart'), version: 4, writtenBy: '3.0.0' });
  const meta = await store.put(
    chartFixture(id, { status, formatVersion: status === 'damaged' ? null : 3 }, raw),
  );
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    { kind: 'folder', path: '/charts' },
  );
  const project = titledChart('Kept in this tab');
  if (status === 'damaged') {
    const result = await session.overwrite(project);
    expect(result).toMatchObject({
      status: 'saved',
      meta: { revision: meta.revision + 1, title: 'Kept in this tab', status: 'ok' },
    });
    expect(await store.get(id)).toEqual({
      meta: result.status === 'saved' && result.meta,
      body: serializeProject(project),
    });
  } else {
    expect(await session.overwrite(project)).toEqual({
      status: 'failed',
      message: 'Saved by OpenStudio 3.0.0. Update this install to open it.',
    });
    expect(await store.get(id)).toEqual({ meta, body: raw });
  }
});

it.each([
  ['browser', 'unavailable', 'failed'],
  ['folder', 'unavailable', 'failed'],
  ['folder', 'stopped', 'stopped'],
] as const)('distinguishes a %s %s store and saves the next complete edit when requests resume', async (location, failure, status) => {
  const ErrorType = failure === 'stopped' ? StoreStoppedError : StoreUnavailableError;
  const { store, opened } = await readyChart();
  const before = await store.get(id);
  let stopped = true;
  const session = createChartSession(
    {
      ...store,
      async getMeta(id) {
        if (stopped) throw new ErrorType('Store request failed.');
        return store.getMeta(id);
      },
    },
    opened,
    { now: () => 200, thumbnail: () => null },
    location === 'folder' ? { kind: 'folder', path: '/charts' } : { kind: 'browser' },
  );
  expect(await session.save(titledChart('First unsaved edit'))).toEqual({
    status,
    message:
      failure === 'stopped'
        ? 'Store request failed.'
        : location === 'folder'
          ? "OpenStudio could not write the chart's file. Try again, or download the project."
          : 'This browser could not save the chart. Try again, or download the project.',
  });
  expect(await store.get(id)).toEqual(before);
  stopped = false;
  const project = titledChart('Next edit');
  const result = await session.save(project);
  expect(result).toMatchObject({
    status: 'saved',
    meta: { title: 'Next edit', revision: opened.revision + 1 },
  });
  expect(await store.get(id)).toEqual({
    meta: result.status === 'saved' && result.meta,
    body: serializeProject(project),
  });
});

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

it('a signed-out server save keeps the edit in the stopped path', async () => {
  const { opened } = await readyChart();
  const store = createHttpStore('https://studio.example.org', {
    fetch: async () => new Response('any body', { status: 401 }),
    token: { currentToken: () => 'csrf', refreshToken: async () => null },
  });
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    {
      kind: 'server',
      host: 'studio.example.org',
    },
  );
  expect(await session.save(opened.project)).toEqual({
    status: 'stopped',
    message: 'Signed out. Sign in again to save.',
    signedOut: true,
  });
});

it('a forbidden server save preserves the role refusal', async () => {
  const { opened } = await readyChart();
  const store = createHttpStore('https://studio.example.org', {
    fetch: async () =>
      Response.json(
        { error: { code: 'forbidden', message: 'Only admins can do this.' } },
        { status: 403 },
      ),
    token: { currentToken: () => 'csrf', refreshToken: async () => null },
  });
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    {
      kind: 'server',
      host: 'studio.example.org',
    },
  );
  expect(await session.save(opened.project)).toEqual({
    status: 'failed',
    message: 'Only admins can do this.',
  });
});

const bea = { id: 'bea', name: 'Bea' };
const luis = { id: 'luis', name: 'Luis' };

it.each([
  {
    scenario: 'one editor across two revisions',
    editors: [bea, bea],
    reconnect: false,
    expected: bea,
  },
  {
    scenario: 'a renamed editor with the same id',
    editors: [bea, { id: 'bea', name: 'Bea Reyes' }],
    reconnect: false,
    expected: { id: 'bea', name: 'Bea Reyes' },
  },
  {
    scenario: 'two editors across two revisions',
    editors: [bea, luis],
    reconnect: false,
    expected: undefined,
  },
  {
    scenario: 'a revision with no event',
    editors: [undefined, bea],
    reconnect: false,
    expected: undefined,
  },
  {
    scenario: 'a reconnect after attributed events',
    editors: [bea, bea],
    reconnect: true,
    expected: undefined,
  },
])('reloads with the shared editor only for $scenario', async ({
  editors,
  reconnect,
  expected,
}) => {
  const { store, opened } = await readyChart();
  const project = titledChart('Latest outside edit');
  const first = await store.put(
    chartFixture(id, {}, serializeProject(titledChart('Earlier outside edit'))),
  );
  const latest = await store.put(chartFixture(id, {}, serializeProject(project)));
  const session = createChartSession(
    store,
    opened,
    { now: () => 300, thumbnail: () => null },
    { kind: 'server', host: 'studio.example.org' },
  );
  const reloaded: unknown[] = [];
  onTestFinished(
    session.followChanges({
      hasUnsavedEdits: () => false,
      reload(project, change, editor) {
        reloaded.push({ project, change, editor });
        return true;
      },
    }),
  );
  // The subscription's initial read is pending while both revision events arrive.
  if (editors[0]) announceLibraryChange(id, first.revision, undefined, editors[0]);
  announceLibraryChange(id, latest.revision, undefined, editors[1]);
  if (reconnect) announceStoreReconnect();
  await vi.waitFor(() =>
    expect(reloaded).toEqual([{ project, change: undefined, editor: expected }]),
  );
});

it.each([
  { scenario: 'different members', editors: [bea, luis], attributed: false },
  {
    scenario: 'one member renamed',
    editors: [bea, { id: 'bea', name: 'Bea Reyes' }],
    attributed: true,
  },
  { scenario: 'local agents without members', editors: [undefined, undefined], attributed: true },
])('merges same-named agent batches only for $scenario', async ({ editors, attributed }) => {
  const { store, opened } = await readyChart();
  const project = titledChart('Latest agent edit');
  const first = await store.put(
    chartFixture(id, {}, serializeProject(titledChart('Earlier agent edit'))),
  );
  const latest = await store.put(chartFixture(id, {}, serializeProject(project)));
  const session = createChartSession(
    store,
    opened,
    { now: () => 300, thumbnail: () => null },
    { kind: 'server', host: 'studio.example.org' },
  );
  const batch: AgentChange = {
    by: 'Claude Code',
    changes: [{ label: 'Set title', operation: 'text.set' }],
  };
  const reloaded: unknown[] = [];
  onTestFinished(
    session.followChanges({
      hasUnsavedEdits: () => false,
      reload(...args) {
        reloaded.push(args);
        return true;
      },
    }),
  );
  announceLibraryChange(id, first.revision, batch, editors[0]);
  announceLibraryChange(id, latest.revision, batch, editors[1]);
  await vi.waitFor(() =>
    expect(reloaded).toEqual([
      [
        project,
        attributed ? { by: batch.by, changes: [...batch.changes, ...batch.changes] } : undefined,
        attributed ? editors[1] : undefined,
      ],
    ]),
  );
});

describe('outside changes announced while a session follows the library', () => {
  const titleChange: ReplyChange = { operation: 'text.set', label: 'Agent title' };
  const axisChange: ReplyChange = { operation: 'axis.setTitle', label: 'Agent axis' };
  const batch: AgentChange = { by: 'Regression client', changes: [titleChange, axisChange] };

  async function sessionFixture() {
    const project = newProject(structuredClone(revenueSpec));
    const store = createMemoryStore();
    const meta = recordFor(project, null, 100);
    const saved = await store.put({ meta, body: serializeProject(project) });
    const session = createChartSession(
      store,
      { status: 'ready', id: meta.id, revision: saved.revision, project },
      { now: () => 200, thumbnail: () => null },
      { kind: 'folder', path: '/charts' },
    );
    const reloads: { project: typeof project; label: string; change?: AgentChange }[] = [];
    onTestFinished(
      session.followChanges({
        hasUnsavedEdits: () => false,
        reload(next, change) {
          reloads.push({ project: next, label: outsideEditLabel(change), change });
          return true;
        },
      }),
    );
    return { project, store, meta, session, reloads };
  }

  it('a skipped revision cannot borrow the last agent event label', async () => {
    const { project, store, meta, reloads } = await sessionFixture();
    const next = {
      ...project,
      spec: { ...project.spec, chrome: { ...project.spec.chrome, title: 'Final title' } },
    };
    await store.put({ meta, body: serializeProject(project) });
    const saved = await store.put({ meta, body: serializeProject(next) });
    announceLibraryChange(meta.id, saved.revision, batch);
    await expect
      .poll(() => reloads)
      .toEqual([{ project: next, label: OUTSIDE_EDIT_UNDO, change: undefined }]);
  });

  it('contiguous agent batches received during a held save become one reload', async () => {
    const project = newProject(structuredClone(revenueSpec));
    const store = createMemoryStore();
    const meta = recordFor(project, null, 100);
    const initial = await store.put({ meta, body: serializeProject(project) });
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    onTestFinished(() => release.resolve());
    const session = createChartSession(
      {
        ...store,
        async put(record, options) {
          const saved = await store.put(record, options);
          entered.resolve();
          await release.promise;
          return saved;
        },
      },
      { status: 'ready', id: meta.id, project, revision: initial.revision },
      { now: () => 200, thumbnail: () => null },
      { kind: 'folder', path: '/charts' },
    );
    const reloaded: { project: typeof project; label: string; change?: AgentChange }[] = [];
    onTestFinished(
      session.followChanges({
        hasUnsavedEdits: () => false,
        reload(next, change) {
          reloaded.push({ project: next, label: outsideEditLabel(change), change });
          return true;
        },
      }),
    );
    const saving = session.save(project);
    await entered.promise;
    const first = await store.put({ meta, body: serializeProject(project) });
    announceLibraryChange(meta.id, first.revision, { by: batch.by, changes: [titleChange] });
    const next = {
      ...project,
      spec: { ...project.spec, chrome: { ...project.spec.chrome, title: 'Held title' } },
    };
    const last = await store.put({ meta, body: serializeProject(next) });
    announceLibraryChange(meta.id, last.revision, { by: batch.by, changes: [axisChange] });
    expect(reloaded).toEqual([]);
    release.resolve();
    expect(await saving).toMatchObject({ status: 'saved', meta: { revision: 2 } });
    await expect
      .poll(() => reloaded)
      .toEqual([{ project: next, label: '2 changes (Regression client)', change: batch }]);
  });

  it.each([
    { name: 'one agent labels both as one step', second: batch.by, expected: batch },
    {
      name: 'two clients keeps the outside-edit label',
      second: 'Other client',
      expected: undefined,
    },
  ])('a reload that skips past two batches from $name', async ({ second, expected }) => {
    const project = newProject(structuredClone(revenueSpec));
    const store = createMemoryStore();
    const meta = recordFor(project, null, 100);
    const initial = await store.put({ meta, body: serializeProject(project) });
    let holdRead = false;
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    onTestFinished(() => release.resolve());
    const session = createChartSession(
      {
        ...store,
        async get(id) {
          if (holdRead) {
            entered.resolve();
            await release.promise;
          }
          return store.get(id);
        },
      },
      { status: 'ready', id: meta.id, project, revision: initial.revision },
      { now: () => 200, thumbnail: () => null },
      { kind: 'folder', path: '/charts' },
    );
    const reloads: { project: typeof project; change?: AgentChange }[] = [];
    onTestFinished(
      session.followChanges({
        hasUnsavedEdits: () => false,
        reload(next, change) {
          reloads.push({ project: next, change });
          return true;
        },
      }),
    );
    const first = await store.put({ meta, body: serializeProject(project) });
    holdRead = true;
    announceLibraryChange(meta.id, first.revision, { by: batch.by, changes: [titleChange] });
    await entered.promise;
    const next = {
      ...project,
      spec: {
        ...project.spec,
        chrome: { ...project.spec.chrome, title: 'Skipped attributed title' },
      },
    };
    const last = await store.put({ meta, body: serializeProject(next) });
    announceLibraryChange(meta.id, last.revision, { by: second, changes: [axisChange] });
    release.resolve();
    await expect.poll(() => reloads).toEqual([{ project: next, change: expected }]);
  });
});
