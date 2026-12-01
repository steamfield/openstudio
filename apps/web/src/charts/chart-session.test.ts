import { parseProject, serializeProject } from '@openstudio/core/project';
import { v1Fixture } from '@openstudio/core/test/fixtures/v1-fixtures';
import { StaleWriteError, StoreFullError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import type { ChartStore } from '@openstudio/library/types';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createChartSession, type OpenedChart, openChart } from './chart-session';
import { onLibraryChange } from './library-events';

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
    JSON.stringify({ ...titledChart('Future chart'), version: 3, writtenBy: '3.0.0' }),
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
  const session = createChartSession(store, opened, { now: () => 200 });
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
  const session = createChartSession(store, opened);
  const change = chartFixture(id, { title: 'Other tab edit' });
  const current = await store.put(change, { expectedRevision: opened.revision });
  expect(await session.save(titledChart('My edit'))).toEqual({ status: 'conflict', current });
  expect(await store.get(id)).toEqual({ meta: current, body: change.body });
});

it('overwrites a live chart using its latest revision', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened);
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
  const session = createChartSession(store, opened);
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
  const conflictSession = createChartSession(conflictStore, {
    status: 'ready',
    id: 'conflict-chart',
    project: titledChart('Original'),
    revision: conflictMeta.revision,
  });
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
  );
  expect(await fullSession.save(titledChart('Unsaved'))).toMatchObject({ status: 'full' });

  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened);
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
  const session = createChartSession(store, opened, { now: () => 200, thumbnail: () => null });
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
  );
  expect(await session.save(titledChart('My edit'))).toEqual({
    status: 'failed',
    message: 'This browser could not save the chart.',
  });
  expect(log).toHaveBeenCalledTimes(1);
});

it('keeps a format refusal’s sentence when a save is refused for size', async () => {
  const { store, opened } = await readyChart();
  const session = createChartSession(store, opened);
  const oversize = { ...titledChart('Big'), source: [{ note: 'x'.repeat(20_000_001) }] };
  expect(await session.save(oversize)).toEqual({
    status: 'failed',
    message: 'This project exceeds 20 MB. Reduce the source data before saving.',
  });
});
