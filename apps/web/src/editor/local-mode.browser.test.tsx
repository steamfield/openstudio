/** The editor over real chart files, including outside edits and a stopped server. */
import { serializeProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, onTestFinished, test, vi } from 'vitest';
import { bootstrapLibrary } from '../charts/bootstrap';
import { DRAFT_KEY, LIBRARY_MARKER_KEY } from '../charts/legacy-migration';
import { openStore } from '../store/open-store';
import { holdAutosave, saveStatus } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import { localServer } from '../test/local-server';
import { openedChartId } from '../test/opened-chart-id';
import { renderStudio } from '../test/studio';

function pretty(project: unknown) {
  return JSON.stringify(project, null, 2);
}

function project() {
  return chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
}

test('the server tag opens the HTTP library at the folder location', async () => {
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected a local server.');
  const opened = await openStore();
  expect({ ...opened, store: opened.store.kind }).toEqual({
    store: 'http',
    token: { currentToken: expect.any(Function), refreshToken: expect.any(Function) },
    unavailableReason: null,
    location: { kind: 'folder', path: studio.local.folder },
  });
  const records = await opened.store.list();
  const files = await studio.local.listCharts();
  expect(records.map(({ id }) => `${id}.studio.json`).sort()).toEqual(files);
});

test.each(['', '{broken', '{"token":false,"folder":"/charts","version":"1"}'])(
  'an unreadable server tag %j refuses a silent browser library fallback',
  async (content) => {
    const meta = document.createElement('meta');
    meta.name = 'openstudio-server';
    meta.content = content;
    document.head.append(meta);
    onTestFinished(() => meta.remove());
    const opened = await openStore();
    expect({ ...opened, store: opened.store.kind }).toEqual({
      store: 'memory',
      unavailableReason: 'OpenStudio sent a page it could not read. Reload the page.',
      location: { kind: 'browser' },
    });
    expect(await opened.store.list()).toEqual([]);
    expect(await indexedDB.databases()).not.toContainEqual(
      expect.objectContaining({ name: 'openstudio' }),
    );
  },
);

test.each(['empty', 'legacy', 'deleted'] as const)(
  'folder bootstrap leaves %s startup to the server',
  async (state) => {
    const local = await localServer();
    const legacy = serializeProject(project());
    localStorage.clear();
    onTestFinished(() => localStorage.clear());
    if (state === 'legacy') localStorage.setItem(DRAFT_KEY, legacy);
    const { store } = await openStore();
    for (const meta of await store.list()) {
      await store.delete(meta.id, 0);
    }
    if (state !== 'deleted') await store.purge(1);
    const before = await store.list({ includeDeleted: true });
    const files = await local.listCharts();
    const library = await bootstrapLibrary();
    expect(library.location).toEqual({ kind: 'folder', path: local.folder });
    expect(library.migrationProblem).toBeNull();
    expect(await library.store.list({ includeDeleted: true })).toEqual(before);
    expect(await local.listCharts()).toEqual(files);
    expect(localStorage.getItem(DRAFT_KEY)).toBe(state === 'legacy' ? legacy : null);
    expect(localStorage.getItem(LIBRARY_MARKER_KEY)).toBeNull();
  },
);

test('pagehide saves the edited project as the complete pretty-printed chart file', async () => {
  const initial = project();
  const studio = await renderStudio({ store: 'local', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  const path = `charts/${openedChartId()}.studio.json`;
  expect(await studio.local.readFile(path)).toBe(pretty(initial));
  holdAutosave();
  await renameDocument(studio, 'A chart on disk');
  expect(await studio.local.readFile(path)).toBe(pretty(initial));
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  // Drop the held debounce: only the pagehide request can complete this save.
  vi.useRealTimers();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await studio.local.readFile(path)).toBe(
    pretty({
      ...initial,
      spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title: 'A chart on disk' } },
    }),
  );
});

test.each(['keep', 'reload'] as const)(
  'an outside file edit conflicts and %s resolves it through the editor',
  async (choice) => {
    const initial = project();
    const studio = await renderStudio({ store: 'local', project: initial });
    if (!studio.local) throw new Error('Expected a local server.');
    const path = `charts/${openedChartId()}.studio.json`;
    const outside = {
      ...initial,
      spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title: 'Changed in the file' } },
    };
    holdAutosave();
    await renameDocument(studio, 'Changed in this tab');
    await studio.local.writeFile(path, pretty(outside));
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    // Drop the held debounce: only the pagehide request can complete this save.
    vi.useRealTimers();
    const notice = studio.getByRole('region', { name: 'Notification' });
    await expect
      .element(notice.getByRole('alert'))
      .toHaveTextContent(
        "This chart's file was changed outside this tab.Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart at revision 2.Load the newer versionKeep this tab's version",
      );
    await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
    const conflictText = (await notice.findElement()).textContent;
    expect(
      notice
        .getByRole('button')
        .elements()
        .map((button) => button.getAttribute('aria-label') ?? button.textContent),
    ).toEqual(['Load the newer version', "Keep this tab's version"]);
    expect(await studio.local.readFile(path)).toBe(pretty(outside));
    await notice
      .getByRole('button', {
        name: choice === 'keep' ? "Keep this tab's version" : 'Load the newer version',
        exact: true,
      })
      .click();
    const title = choice === 'keep' ? 'Changed in this tab' : 'Changed in the file';
    await expect
      .element(studio.getByRole('button', { name: `${title}, document menu`, exact: true }))
      .toBeVisible();
    await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
    expect(await studio.local.readFile(path)).toBe(
      pretty(
        choice === 'keep'
          ? {
              ...initial,
              spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title } },
            }
          : outside,
      ),
    );
    expect(conflictText).toBe(
      "This chart's file was changed outside this tab.Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart at revision 2.Load the newer versionKeep this tab's version",
    );
  },
);

test('a stopped server keeps the canvas edit and the next edit saves both after restart', async () => {
  const initial = project();
  const studio = await renderStudio({ store: 'local', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  const path = `charts/${openedChartId()}.studio.json`;
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  const proceed = studio.getByRole('button', { name: 'Proceed', exact: true });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const primary = getComputedStyle(await proceed.findElement()).backgroundColor;
  await studio.local.stop();
  await renameDocument(studio, 'Kept while stopped');
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  await expect
    .element(studio.getByRole('button', { name: 'Kept while stopped, document menu', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: /Kept while stopped/ }).first())
    .toBeInTheDocument();
  await expect
    .poll(() => ({
      whole: notice.query()?.textContent,
      text: notice
        .getByRole('status')
        .elements()
        .map((status) => status.textContent),
      links: notice
        .getByRole('link')
        .elements()
        .map((link) => link.textContent),
      alerts: notice
        .getByRole('alert')
        .elements()
        .map((alert) => alert.textContent),
      buttons: notice
        .getByRole('button')
        .elements()
        .map((button) => button.getAttribute('aria-label') ?? button.textContent),
    }))
    .toEqual({
      whole: 'OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.',
      text: ['OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.'],
      links: [],
      alerts: [],
      buttons: [],
    });
  // The stopped notice adds no primary action: Proceed stays the one primary button. Buttons
  // fade between variants, so read the colors once every transition has run.
  await Promise.all(document.getAnimations().map((animation) => animation.finished));
  expect(
    studio
      .getByRole('button')
      .elements()
      .filter((button) => getComputedStyle(button).backgroundColor === primary)
      .map((button) => button.textContent?.trim()),
  ).toEqual(['Proceed']);
  expect(await studio.local.readFile(path)).toBe(pretty(initial));
  await studio.local.restart();
  expect((await studio.local.readFile('.openstudio/token')).trim()).toBe(studio.local.token);
  // An independent edit must preserve the title that failed to save.
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  const subtitle = studio.getByRole('textbox', { name: 'Description', exact: true });
  await subtitle.fill('Saved after restart');
  await studio.userEvent.keyboard('{Tab}');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect
    .poll(() =>
      notice
        .getByRole('alert')
        .elements()
        .map((alert) => alert.textContent),
    )
    .toEqual([]);
  expect(await studio.local.readFile(path)).toBe(
    pretty({
      ...initial,
      spec: {
        ...initial.spec,
        chrome: {
          ...initial.spec.chrome,
          title: 'Kept while stopped',
          subtitle: 'Saved after restart',
        },
      },
    }),
  );
});

test('a server restarted with a new token saves the next edit and follows outside changes', async () => {
  const initial = project();
  const studio = await renderStudio({ store: 'local', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  const path = `charts/${openedChartId()}.studio.json`;
  const titled = (title: string) =>
    pretty({ ...initial, spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title } } });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await studio.local.restartWithToken();
  // The page still holds the old token, so this save is refused until the editor reads the
  // restarted server's page for the new one.
  await renameDocument(studio, 'Saved with the refreshed token');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await studio.local.readFile(path)).toBe(titled('Saved with the refreshed token'));
  await studio.local.writeFile(path, titled('Outside after token refresh'));
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Outside after token refresh, document menu',
        exact: true,
      }),
    )
    .toBeVisible();
});
