/** Verifies how a session follows assistant edits announced through the library. */
import type { ReplyChange } from '@openstudio/core/assistant/transcript';
import { serializeProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { recordFor } from '@openstudio/library/chart-record';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createChartSession } from './chart-session';
import { id, readyChart } from './chart-session.test-support';
import { type AgentChange, announceLibraryChange, announceStoreReconnect } from './library-events';
import { OUTSIDE_EDIT_UNDO, outsideEditLabel } from './store-words';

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
])(
  'reloads with the shared editor only for $scenario',
  async ({ editors, reconnect, expected }) => {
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
  },
);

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
    const project = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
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
    const project = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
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
    const project = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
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
