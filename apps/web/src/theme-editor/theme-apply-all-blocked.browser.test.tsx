/** Exercises apply-all when reads block, fail or race: going back, open and conflict messages, library events and leaving. */

import { parseProject, serializeProject } from '@openstudio/core/project';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { expect, onTestFinished, test, vi } from 'vitest';
import { announceChartWrite } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { holdChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { sport } from '../test/theme-editor';
import {
  changed,
  confirm,
  named,
  records,
  result,
  saveChartTheme,
} from './theme-apply-all.test-support';

/** Delays delivery of one completed native read, while permitting another tab's real write. */
function pauseChartRead() {
  const completed = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const original = IDBTransaction.prototype.addEventListener;
  const listener = vi
    .spyOn(IDBTransaction.prototype, 'addEventListener')
    .mockImplementation(function (this: IDBTransaction, type, callback, options) {
      if (
        type !== 'complete' ||
        this.mode !== 'readonly' ||
        !this.objectStoreNames.contains('bodies') ||
        typeof callback !== 'function'
      ) {
        original.call(this, type, callback, options);
        return;
      }
      listener.mockRestore();
      original.call(
        this,
        type,
        (event) => {
          completed.resolve();
          void resume.promise.then(() => callback.call(this, event));
        },
        options,
      );
    });
  onTestFinished(() => {
    listener.mockRestore();
    resume.resolve();
  });
  return { completed: completed.promise, resume: resume.resolve };
}

test('going back before a blocked read completes stops updates and releases every lock', async () => {
  const studio = await renderStudio({
    project: named('A chart'),
    charts: [named('B chart'), named('C chart')],
    themes: { stored: [changed] },
    hash: '#/',
  });
  const { store } = await openStore();
  const before = await records(store);
  const first = before.find(({ meta }) => meta.title === 'A chart');
  if (!first) throw new Error('The first chart is missing');
  location.hash = '#/themes/herald';
  const dialog = await confirm(studio, 'Herald', 3);
  const release = await holdChartWrites();
  onTestFinished(release);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await expect
    .poll(async () =>
      (await navigator.locks.query()).held?.some(
        (lock) => lock.name === `openstudio.chart.${first.meta.id}`,
      ),
    )
    .toBe(true);
  await expect.element(dialog.getByRole('status')).toHaveTextContent('Applying… 0 of 3');
  history.back();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await release();
  // The queued lock is granted after the cancelled run releases its claim.
  await navigator.locks.request(`openstudio.chart.${first.meta.id}`, () => {});
  const names = before.map(({ meta }) => `openstudio.chart.${meta.id}`);
  await expect
    .poll(async () => {
      const locks = await navigator.locks.query();
      return [...(locks.held ?? []), ...(locks.pending ?? [])].filter((lock) =>
        names.includes(lock.name ?? ''),
      );
    })
    .toEqual([]);
  const after = await records(store);
  for (const original of before) {
    const actual = after.find(({ meta }) => meta.id === original.meta.id);
    expect(actual).toEqual(original);
  }
});

test('shows distinct open and conflict failure messages and keeps the outside writes', async () => {
  const studio = await renderStudio({
    project: named('A conflict'),
    charts: [named('B unreadable')],
    themes: { stored: [changed] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const before = await records(store);
  const a = before.find(({ meta }) => meta.title === 'A conflict');
  const b = before.find(({ meta }) => meta.title === 'B unreadable');
  if (!a || !b) throw new Error('The failure charts are missing');
  const dialog = await confirm(studio, 'Herald', 2);
  await store.put(
    {
      ...b,
      meta: {
        ...b.meta,
        status: 'damaged',
        statusReason: 'Repair this chart file before applying a theme.',
      },
    },
    { expectedRevision: b.meta.revision },
  );
  const paused = pauseChartRead();
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await paused.completed;
  const external = await saveChartTheme(store, a.meta.id, {
    ...changed,
    config: { ...changed.config, colors: { ...changed.config.colors, background: '#aabbcc' } },
  });
  const savedBeforeResume = await records(store);
  paused.resume();
  await result(
    studio,
    'Updated 0 charts.Could not update 2 charts: A conflict, B unreadable.A conflict changed elsewhere while updating. Review the chart and apply again.Repair this chart file before applying a theme.',
  );
  expect(await records(store)).toEqual(savedBeforeResume);
  expect(await store.get(a.meta.id)).toEqual(external);
});

test('a chart-library listing failure uses chart recovery copy', async () => {
  const studio = await renderStudio({ themes: { stored: [changed] }, hash: '#/new' });
  const original = IDBObjectStore.prototype.getAll;
  const read = vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'meta') throw new DOMException('Chart library unavailable', 'UnknownError');
    return original.apply(this, args);
  });
  onTestFinished(() => read.mockRestore());
  location.hash = '#/themes/herald';
  await expect
    .poll(
      async () =>
        (await studio.getByRole('region', { name: 'Theme notices', exact: true }).findElement())
          .textContent,
    )
    .toBe('Charts could not be loaded. Reload the page to try again.');
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
});

test('library events read only the named theme chart and ignore unrelated chart bodies', async () => {
  const studio = await renderStudio({
    project: named('Needs updating'),
    charts: [named('Already current', changed), named('Sport chart', sport)],
    themes: { stored: [changed, sport] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const before = await records(store);
  const target = before.find(({ meta }) => meta.title === 'Needs updating');
  const other = before.find(({ meta }) => meta.title === 'Sport chart');
  if (!target || !other) throw new Error('The event charts are missing');
  const dialog = await confirm(studio, 'Herald', 1);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  // A real outside write is in place before its library event is relayed to the screen.
  await store.put(
    { ...target, body: serializeProject(withTheme(parseProject(target.body), changed)) },
    { expectedRevision: target.meta.revision },
  );
  const reads: (IDBValidKey | IDBKeyRange)[] = [];
  const original = IDBObjectStore.prototype.get;
  const read = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (this.name === 'bodies') reads.push(key);
    return original.call(this, key);
  });
  onTestFinished(() => read.mockRestore());
  announceChartWrite(other.meta.id, other.meta.revision, { kind: 'browser' });
  announceChartWrite(target.meta.id, target.meta.revision + 1, { kind: 'browser' });
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
  expect(reads).toEqual([target.meta.id]);
});

test('reports a different theme with identical settings as changed since confirmation', async () => {
  const studio = await renderStudio({
    project: named('Changed chart'),
    themes: { stored: [changed] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const [before] = await records(store);
  const dialog = await confirm(studio, 'Herald', 1);
  const external = await saveChartTheme(store, before.meta.id, {
    ...changed,
    id: 'other',
    name: 'Other',
  });
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 0 charts.Changed since confirmation: Changed chart. Review them and apply again.',
  );
  expect(await store.get(before.meta.id)).toEqual(external);
});

test('leaving while a chart read is blocked does not update it', async () => {
  const studio = await renderStudio({
    project: named('Blocked chart'),
    themes: { stored: [changed] },
    hash: '#/',
  });
  const { store } = await openStore();
  const before = await records(store);
  location.hash = '#/themes/herald';
  const dialog = await confirm(studio, 'Herald', 1);
  const release = await holdChartWrites();
  onTestFinished(release);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await expect
    .poll(async () =>
      (await navigator.locks.query()).held?.some(
        (lock) => lock.name === `openstudio.chart.${before[0].meta.id}`,
      ),
    )
    .toBe(true);
  history.back();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await release();
  await navigator.locks.request(`openstudio.chart.${before[0].meta.id}`, () => {});
  expect(await records(store)).toEqual(before);
});
