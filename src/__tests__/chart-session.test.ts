import { expect, it } from 'vitest';
import { createChartSession, type OpenedChart, openChart } from '../charts/chart-session';
import { parseProject, serializeProject } from '../core/project';
import { StaleWriteError, StoreFullError } from '../store/errors';
import { createMemoryStore } from '../store/memory-store';
import type { ChartStore } from '../store/types';
import { chartFixture, titledChart } from '../test/chart-fixtures';
import { v1Fixture } from './v1-fixtures';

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
