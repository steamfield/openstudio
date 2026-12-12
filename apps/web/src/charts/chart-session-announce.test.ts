/** Verifies what a save announces to the library and its thumbnail. */
import { serializeProject } from '@openstudio/core/project';
import { StoreFullError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createChartSession } from './chart-session';
import { id, readyChart } from './chart-session.test-support';
import { onLibraryChange } from './library-events';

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
