import { applyOperation } from '@openstudio/core/operations/apply';
import {
  newProject,
  parseProject,
  type StudioProject,
  serializeProject,
} from '@openstudio/core/project';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { ChartRecord, ChartStore } from '@openstudio/library/types';
import { expect, onTestFinished, test, vi } from 'vitest';
import { claimChart } from '../charts/chart-lock';
import { createChartSession, openChart } from '../charts/chart-session';
import { announceChartWrite } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { chartBackground } from '../test/chart-background';
import { holdChartLock } from '../test/chart-lock';
import { documentTrigger, renameDocument } from '../test/document-menu';
import { failChartWrites, holdChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { chart, herald, sport, store as themeStore } from '../test/theme-editor';
import { preview } from '../test/visualize-step';
import { openTheme } from '../themes/theme-library';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const changed: StudioTheme = {
  ...herald,
  config: { ...herald.config, colors: { ...herald.config.colors, background: '#f0e0d0' } },
};
function named(title: string, theme = herald): StudioProject {
  return withTheme(newProject({ ...chart.spec, chrome: { title } }), theme);
}
async function records(store: ChartStore): Promise<ChartRecord[]> {
  return Promise.all(
    (await store.list()).map(async ({ id }) => {
      const record = await store.get(id);
      if (!record) throw new Error(`Missing chart ${id}`);
      return record;
    }),
  );
}
async function confirm(studio: Studio, name: string, count: number) {
  await studio.getByRole('button', { name: 'Apply to all charts', exact: true }).click();
  const dialog = studio.getByRole('dialog', {
    name: `Apply ${name} to ${count} ${count === 1 ? 'chart' : 'charts'}?`,
    exact: true,
  });
  await expect
    .poll(async () => (await dialog.findElement()).textContent)
    .toBe(
      `Apply ${name} to ${count} ${count === 1 ? 'chart' : 'charts'}?Charts open in another tab are skipped. This can’t be undone from the chart.CancelApply to charts`,
    );
  await expect.element(dialog.getByRole('button', { name: 'Cancel', exact: true })).toHaveFocus();
  return dialog;
}
async function result(studio: Studio, text: string) {
  await expect
    .poll(
      async () =>
        (
          await studio
            .getByRole('region', { name: 'Theme application results', exact: true })
            .findElement()
        ).textContent,
    )
    .toBe(text);
  await expect
    .element(studio.getByRole('region', { name: 'Theme application results', exact: true }))
    .toHaveFocus();
}
async function savedTheme(): Promise<StudioTheme> {
  const opened = await openTheme(await themeStore(), herald.id);
  if (opened.kind !== 'stored') throw new Error('Herald is missing');
  return opened.theme;
}

async function saveChartTheme(store: ChartStore, id: string, theme: StudioTheme) {
  const opened = await openChart(store, id);
  if (opened.status !== 'ready') throw new Error('The chart is not readable');
  const applied = applyOperation(
    opened.project,
    { name: 'theme.apply', input: { theme } },
    { now: Date.now, newId: () => crypto.randomUUID() },
  );
  if (!applied.ok) throw new Error(applied.message);
  const saved = await createChartSession(
    store,
    opened,
    { now: Date.now },
    { kind: 'browser' },
  ).save(applied.project);
  expect(saved.status).toBe('saved');
  const record = await store.get(id);
  if (!record) throw new Error('The updated chart is missing');
  return record;
}
function expectUpdated(actual: ChartRecord | undefined, before: ChartRecord, theme: StudioTheme) {
  if (!actual) throw new Error('The updated chart is missing');
  const expected = withTheme(parseProject(before.body), theme);
  expect(parseProject(actual.body)).toEqual(expected);
  expect(actual.meta).toEqual({
    ...before.meta,
    revision: before.meta.revision + 1,
    updatedAt: actual.meta.updatedAt,
    bytes: new TextEncoder().encode(serializeProject(expected)).length,
    thumbnail: expect.any(String),
    themeId: theme.id,
  });
  expect(actual.meta.updatedAt).toBeGreaterThan(before.meta.updatedAt);
  expect(actual.meta.thumbnail).toMatch(/^<svg[\s>]/);
}

// Makes three charts through the UI, which takes CI's runner past the 15 s default.
test('saves a theme update to three user-created Herald charts and reopens the new drawing', async () => {
  const studio = await renderStudio({
    project: newProject(chart.spec),
    themes: { stored: [herald] },
    hash: '#/visualize/layout',
  });
  await studio
    .getByRole('group', { name: 'Theme', exact: true })
    .getByRole('row', { name: 'Herald Yours', exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Apply theme “Herald”');
  await renameDocument(studio, 'First chart');
  for (const title of ['Second chart', 'Third chart']) {
    await documentTrigger(studio).click();
    await studio
      .getByRole('dialog')
      .getByRole('button', { name: 'Duplicate', exact: true })
      .click();
    await expect.element(documentTrigger(studio)).toHaveAccessibleName(/^Copy of /);
    await renameDocument(studio, title);
  }
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  const { store } = await openStore();
  await expect
    .poll(async () => (await store.list()).map(({ title }) => title).sort())
    .toEqual(['First chart', 'Second chart', 'Third chart']);
  const before = await records(store);
  expect(
    before
      .map(({ meta, body }) => ({ title: meta.title, theme: parseProject(body).theme }))
      .sort((a, b) => a.title.localeCompare(b.title)),
  ).toEqual(
    ['First chart', 'Second chart', 'Third chart'].map((title) => ({
      title,
      theme: { ref: { id: 'herald', name: 'Herald' } },
    })),
  );
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('textbox', { name: 'Background', exact: true }).fill('#f0e0d0');
  await studio.userEvent.tab();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .toBeEnabled();
  const saved = await savedTheme();
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Theme', exact: true })
        .getByText('Theme updated', { exact: true }),
    )
    .toBeVisible();
  await studio.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Unsaved name');
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .toHaveAccessibleDescription('Save the theme first.');
  await studio.getByRole('button', { name: 'Discard changes', exact: true }).click();
  let dialog = await confirm(studio, 'Herald', 3);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await records(store)).toEqual(before);
  dialog = await confirm(studio, 'Herald', 3);
  const first = before.find(({ meta }) => meta.title === 'First chart');
  if (!first) throw new Error('The first chart is missing');
  const external = await saveChartTheme(store, first.meta.id, saved);
  const release = await holdChartWrites();
  onTestFinished(release);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await expect.element(dialog.getByRole('status')).toHaveTextContent('Applying… 0 of 3');
  await expect.element(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
  await release();
  await result(studio, 'Updated 2 charts.Already up to date: First chart.');
  expect(await store.get(first.meta.id)).toEqual(external);
  const updatedRecords = await records(store);
  for (const original of before) {
    if (original.meta.id !== first.meta.id)
      expectUpdated(
        updatedRecords.find(({ meta }) => meta.id === original.meta.id),
        original,
        saved,
      );
  }
  await expect
    .poll(async () =>
      Object.fromEntries(
        (await records(store)).map(({ meta, body }) => [meta.id, parseProject(body)]),
      ),
    )
    .toEqual(
      Object.fromEntries(
        before.map(({ meta, body }) => [meta.id, withTheme(parseProject(body), saved)]),
      ),
    );
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
  for (const [index, { meta }] of before.entries()) {
    if (index === 0) {
      await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
      await studio.getByRole('link', { name: meta.title, exact: true }).click();
      await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
    } else location.hash = `#/chart/${meta.id}/visualize/layout`;
    await expect
      .element(documentTrigger(studio))
      .toHaveAccessibleName(`${meta.title}, document menu`);
    const section = studio.getByRole('group', { name: 'Theme', exact: true });
    await expect
      .element(section.getByRole('row', { name: 'Herald In use · Yours', exact: true }))
      .toHaveAttribute('aria-selected', 'true');
    await expect
      .element(section.getByText('Theme updated', { exact: true }))
      .not.toBeInTheDocument();
    const host = await preview(studio).findElement();
    await expect.poll(() => chartBackground(host)).toBe('#f0e0d0');
  }
}, 45_000);

test('skips owners in another tab and this tab, and leaves current and unrelated charts untouched', async () => {
  const studio = await renderStudio({
    project: named('Update me'),
    charts: [
      named('Other tab'),
      named('This tab'),
      named('Already current', changed),
      named('Sport chart', sport),
    ],
    themes: { stored: [changed, sport] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const before = await records(store);
  const other = before.find(({ meta }) => meta.title === 'Other tab');
  const local = before.find(({ meta }) => meta.title === 'This tab');
  if (!other || !local) throw new Error('The owner charts are missing');
  const releaseOther = await holdChartLock(other.meta.id);
  const claim = await claimChart(local.meta.id);
  onTestFinished(() => claim.release());
  expect(claim.role).toBe('owner');
  const dialog = await confirm(studio, 'Herald', 3);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 1 chart.Skipped 2 charts open in another tab: Other tab, This tab. Close them and apply again.',
  );
  const after = await records(store);
  for (const original of before) {
    const actual = after.find(({ meta }) => meta.id === original.meta.id);
    if (original.meta.title === 'Update me') {
      expectUpdated(actual, original, changed);
    } else expect(actual).toEqual(original);
  }
  claim.release();
  await releaseOther();
  const retry = await confirm(studio, 'Herald', 2);
  await retry.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Updated 2 charts.');
  const retried = await records(store);
  for (const original of before) {
    const actual = retried.find(({ meta }) => meta.id === original.meta.id);
    if (['Other tab', 'This tab'].includes(original.meta.title))
      expectUpdated(actual, original, changed);
    else expect(actual).toEqual(after.find(({ meta }) => meta.id === original.meta.id));
  }
  await studio.getByText('Use for new charts', { exact: true }).click();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .toBeChecked();
  await expect
    .element(studio.getByRole('region', { name: 'Theme application results', exact: true }))
    .not.toBeInTheDocument();
});

test('excludes damaged charts and names each save failure, then releases claims for retry', async () => {
  const studio = await renderStudio({
    project: named('First chart'),
    charts: [named('Second chart'), named('Damaged chart')],
    themes: { stored: [changed] },
    hash: '#/',
  });
  const { store } = await openStore();
  const initial = await records(store);
  const damaged = initial.find(({ meta }) => meta.title === 'Damaged chart');
  if (!damaged) throw new Error('The damaged chart is missing');
  await store.put(
    {
      meta: { ...damaged.meta, status: 'damaged', statusReason: 'This chart cannot be read.' },
      body: '{broken',
    },
    { expectedRevision: damaged.meta.revision },
  );
  const before = await records(store);
  location.hash = '#/themes/herald';
  let dialog = await confirm(studio, 'Herald', 2);
  failChartWrites();
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 0 charts.Could not update 2 charts: First chart, Second chart.This browser is out of space',
  );
  expect(await records(store)).toEqual(before);
  restoreChartWrites();
  dialog = await confirm(studio, 'Herald', 2);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Updated 2 charts.');
  const after = await records(store);
  for (const original of before) {
    const actual = after.find(({ meta }) => meta.id === original.meta.id);
    if (original.meta.status === 'damaged') expect(actual).toEqual(original);
    else
      expect(actual && parseProject(actual.body)).toEqual(
        withTheme(parseProject(original.body), changed),
      );
  }
});

test('offers apply-all for an outdated built-in snapshot while a current theme has no action', async () => {
  const broadsheet = BUILT_IN_THEMES[1];
  const old = {
    ...broadsheet,
    config: {
      ...broadsheet.config,
      colors: { ...broadsheet.config.colors, background: '#f0e0d0' },
    },
  };
  const studio = await renderStudio({
    project: named('Old broadsheet', old),
    charts: [named('Current broadsheet', broadsheet), named('Current Clarity', BUILT_IN_THEMES[0])],
    hash: '#/themes/clarity',
  });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Clarity');
  const usage = studio.getByRole('region', { name: 'Theme chart usage', exact: true });
  await expect.element(usage).toHaveAttribute('aria-busy', 'false');
  await expect.element(usage).toHaveTextContent('1 chart');
  await expect
    .element(studio.getByRole('button', { name: 'Apply to all charts', exact: true }))
    .not.toBeInTheDocument();
  await studio
    .getByRole('grid', { name: 'Themes', exact: true })
    .getByRole('row', { name: 'Broadsheet Built in', exact: true })
    .click();
  const { store } = await openStore();
  const before = await records(store);
  const dialog = await confirm(studio, 'Broadsheet', 1);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Updated 1 chart.');
  const after = await records(store);
  for (const original of before) {
    const actual = after.find(({ meta }) => meta.id === original.meta.id);
    if (original.meta.title === 'Old broadsheet')
      expect(actual && parseProject(actual.body)).toEqual(
        withTheme(parseProject(original.body), broadsheet),
      );
    else expect(actual).toEqual(original);
  }
});

test.each([
  'content',
  'revision',
  'deletion',
] as const)('stops when the confirmed theme changes by %s', async (change) => {
  const studio = await renderStudio({
    project: named('First chart'),
    charts: [named('Second chart')],
    themes: { stored: [changed] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const before = await records(store);
  const dialog = await confirm(studio, 'Herald', 2);
  const themes = await themeStore();
  const current = await themes.get('herald');
  if (!current) throw new Error('The confirmed theme is missing');
  if (change === 'deletion')
    await themes.delete('herald', { expectedRevision: current.meta.revision });
  else
    await themes.put(
      {
        ...current,
        body: JSON.stringify(
          change === 'content'
            ? {
                ...changed,
                config: {
                  ...changed.config,
                  colors: { ...changed.config.colors, background: '#aabbcc' },
                },
              }
            : changed,
        ),
      },
      { expectedRevision: current.meta.revision },
    );
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(studio, 'Herald changed since you opened this. Review it and apply again.');
  expect(await records(store)).toEqual(before);
});

test('keeps a chart snapshot changed since confirmation and names it for review', async () => {
  const studio = await renderStudio({
    project: named('Changed chart'),
    themes: { stored: [changed] },
    hash: '#/themes/herald',
  });
  const { store } = await openStore();
  const [before] = await records(store);
  const dialog = await confirm(studio, 'Herald', 1);
  const newer = {
    ...changed,
    config: { ...changed.config, colors: { ...changed.config.colors, background: '#aabbcc' } },
  };
  const external = await saveChartTheme(store, before.meta.id, newer);
  await dialog.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await result(
    studio,
    'Updated 0 charts.Changed since confirmation: Changed chart. Review them and apply again.',
  );
  expect(await store.get(before.meta.id)).toEqual(external);
});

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
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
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
        [...this.objectStoreNames].join(',') !== 'bodies,meta' ||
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
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  await release();
  await navigator.locks.request(`openstudio.chart.${before[0].meta.id}`, () => {});
  expect(await records(store)).toEqual(before);
});
