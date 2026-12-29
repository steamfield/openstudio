/** Exercises how an outside write reloads the open chart: undo steps, focused fields, open dialogs, selection, fix previews and live typing. */
import { parseProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { branchVisits } from '@openstudio/core/test/generate/branch-visits';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { chartTitle } from '@openstudio/library/chart-record';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { onLibraryChange } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { addTypedNote, annotationRow } from '../test/annotate-step';
import { holdAutosave, saveStatus } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { choose, select } from '../test/data-step';
import { documentMenu, renameDocument, retitled } from '../test/document-menu';
import { network } from '../test/network/browser';
import { forwardToServer, localRoute, recordStudioExchanges } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { expectTooltip } from '../test/tooltip';
import { AUTOSAVE_DELAY_MS } from './autosave';
import { outsideWrite, path, pretty, traceRequests } from './live-changes.test-support';

test('an outside edit updates the saved canvas and Undo restores the previous chart as one named step', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const original = chartTitle(initial.spec);
  const studio = await renderStudio({ store: 'local', project: initial });
  await expect.element(documentMenu(studio, original)).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: new RegExp(original) }).first())
    .toBeInTheDocument();
  await outsideWrite(studio, retitled(initial, 'Written outside'));
  await expect.element(documentMenu(studio, 'Written outside')).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: /Written outside/ }).first())
    .toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expectTooltip(studio, undo, /^Undo: change made outside the editor$/);
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await undo.click();
  await expect.element(documentMenu(studio, original)).toBeVisible();
  await expect.element(undo).toBeDisabled();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await studio.local?.readFile(path())).toBe(pretty(initial));
  if (!studio.local) throw new Error('Expected a local server.');
  await studio.local.stop();
  await studio.local.writeFile(path(), pretty(retitled(initial, 'Written while disconnected')));
  await studio.local.restart();
  await expect.element(documentMenu(studio, 'Written while disconnected')).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: /Written while disconnected/ }).first())
    .toBeInTheDocument();
  await expectTooltip(studio, undo, /^Undo: change made outside the editor$/);
});

test('an outside write keeps typed text in a focused commit-on-blur field', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const studio = await renderStudio({
    store: 'local',
    project: initial,
    hash: '#/visualize/annotate',
  });
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await alt.fill('The author is still typing this description');
  const matchingDraft = retitled(initial, 'Outside matched the typed draft');
  matchingDraft.spec.a11y = {
    ...matchingDraft.spec.a11y,
    description: 'The author is still typing this description',
  };
  await outsideWrite(studio, matchingDraft);
  await expect.element(documentMenu(studio, 'Outside matched the typed draft')).toBeVisible();
  await expect.element(alt).toHaveValue('The author is still typing this description');
  const conflictingDraft = retitled(initial, 'Outside during typing');
  conflictingDraft.spec.a11y = {
    ...conflictingDraft.spec.a11y,
    description: 'Another description from the file',
  };
  await outsideWrite(studio, conflictingDraft);
  await expect.element(documentMenu(studio, 'Outside during typing')).toBeVisible();
  await expect.element(alt).toHaveValue('The author is still typing this description');
  await studio.userEvent.tab();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const saved = await studio.local?.readFile(path());
  expect(saved && JSON.parse(saved)).toEqual({
    ...retitled(initial, 'Outside during typing'),
    spec: {
      ...retitled(initial, 'Outside during typing').spec,
      a11y: {
        ...initial.spec.a11y,
        description: 'The author is still typing this description',
      },
    },
  });
});

test('an outside write leaves Import and its pasted table open but resets replacement choices', async () => {
  const initial = chartProject('line', {
    title: 'Original chart',
    refine: 0,
    table: dataTable(
      [
        { region: 'North', total: 1 },
        { region: 'South', total: 2 },
      ],
      { roles: { labels: ['region'], values: ['total'] } },
    ),
  });
  const studio = await renderStudio({ store: 'local', project: initial, hash: '#/data' });
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Start with your data', exact: true });
  const paste = dialog.getByRole('textbox', { name: 'Or paste data', exact: true });
  await paste.fill('region,value\nNorth,3\nSouth,8');
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  const columns = dialog.getByRole('group', { name: 'Match replacement columns' });
  await choose(studio, 'total', 'value', columns);
  await expect.element(select(columns, 'total')).toHaveTextContent('value');
  const submit = dialog.getByRole('button', { name: 'Replace data', exact: true });
  await expect.element(submit).toBeEnabled();
  await outsideWrite(studio, retitled(initial, 'Outside with Import open'));
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Outside with Import open, document menu',
        exact: true,
        includeHidden: true,
      }),
    )
    .toBeInTheDocument();
  await expect.element(dialog).toBeVisible();
  await expect.element(paste).toHaveValue('region,value\nNorth,3\nSouth,8');
  await expect
    .element(dialog.getByText('The chart changed. Review the replacement again.', { exact: true }))
    .toBeVisible();
  await expect.element(select(columns, 'total')).toHaveTextContent('Choose replacement column');
  await expect.element(submit).toBeDisabled();
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('Map the replacement fields: total.');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(documentMenu(studio, 'Outside with Import open')).toBeVisible();
});

test('a reload clears the old redo and Undo and Redo describe exactly the outside change', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  await renameDocument(studio, 'First edit');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await renameDocument(studio, 'Second edit');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const redo = studio.getByRole('button', { name: 'Redo', exact: true });
  await undo.click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(redo).toHaveAccessibleDescription('Rename to “Second edit”');
  await outsideWrite(studio, retitled(initial, 'Outside after undo'));
  await expect.element(documentMenu(studio, 'Outside after undo')).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('change made outside the editor');
  await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
  await expect.element(redo).toBeDisabled();
  await undo.click();
  await expect.element(documentMenu(studio, 'First edit')).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('Rename to “First edit”');
  await expect.element(redo).toHaveAccessibleDescription('change made outside the editor');
  await redo.click();
  await expect.element(documentMenu(studio, 'Outside after undo')).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('change made outside the editor');
  await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
});

test('a folder viewer follows the owner save with Undo and Redo unavailable', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  await holdChartLock(route.id, true);
  await expect
    .element(studio.getByRole('button', { name: 'Take over', exact: true }))
    .toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const redo = studio.getByRole('button', { name: 'Redo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Nothing to undo');
  const { store } = await openStore();
  const record = await store.get(route.id);
  if (!record) throw new Error('Expected the saved chart.');
  const owner = retitled(initial, 'Saved by the owning tab');
  await store.put(
    { meta: record.meta, body: pretty(owner) },
    { expectedRevision: record.meta.revision },
  );
  await expect.element(documentMenu(studio, 'Saved by the owning tab')).toBeVisible();
  await expect.element(undo).toBeDisabled();
  await expect.element(undo).toHaveAccessibleDescription('Nothing to undo');
  await expect.element(redo).toBeDisabled();
  await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
});

test('an outside write loses no LiveInput frame racing the autosave debounce and completion', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const responseReady = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let holdPut = false;
  let trackReload = false;
  const reloads: string[] = [];
  network.use(
    localRoute(
      '*',
      () => true,
      async ({ request }) => {
        const { pathname } = new URL(request.url);
        if (trackReload && request.method === 'GET' && /\/charts\/[^/]+$/.test(pathname))
          reloads.push(pathname);
        if (holdPut && request.method === 'PUT') {
          holdPut = false;
          const response = await forwardToServer(request);
          responseReady.resolve();
          await release.promise;
          return response;
        }
      },
    ),
  );
  const studio = await renderStudio({
    store: 'local',
    project: initial,
    hash: '#/visualize/annotate',
  });
  const description = studio.getByRole('textbox', { name: 'Description', exact: true });
  holdAutosave();
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
  await description.fill('First frame');
  vi.advanceTimersToNextFrame();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saving');
  holdPut = true;
  vi.advanceTimersByTime(350);
  await responseReady.promise;
  await description.fill('Last frame must survive');
  release.resolve();
  vi.advanceTimersToNextFrame();
  await expect.element(description).toHaveValue('Last frame must survive');
  trackReload = true;
  await outsideWrite(studio, retitled(initial, 'Outside while the next frame is unsaved'));
  expect(reloads).toEqual([]);
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  // Drop the held debounce: only the pagehide request can complete this save.
  vi.useRealTimers();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .toHaveTextContent(
      "This chart's file was changed outside this tab.Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart at revision 3.Load the newer versionKeep this tab's version",
    );
  await expect.element(description).toHaveValue('Last frame must survive');
});

test('focusing an untouched commit-on-blur field accepts its outside value and blur writes nothing', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const log = recordStudioExchanges();
  const studio = await renderStudio({
    store: 'local',
    project: initial,
    hash: '#/visualize/annotate',
  });
  if (!studio.local) throw new Error('Expected a local server.');
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await expect.element(alt).toHaveValue('');
  await alt.click();
  await expect.element(alt).toHaveFocus();
  const outside = retitled(initial, 'Outside changed the untouched field');
  outside.spec.a11y = { ...outside.spec.a11y, description: 'This description was written outside' };
  await outsideWrite(studio, outside);
  await expect.element(documentMenu(studio, 'Outside changed the untouched field')).toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const before = await (await studio.local.request(`/charts/${route.id}`)).json();
  holdAutosave();
  const trackedFrom = log.length;
  await studio.userEvent.tab();
  vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
  await expect.element(alt).toHaveValue('This description was written outside');
  const requests = log.slice(trackedFrom).map(({ method, path }) => ({ method, path }));
  expect(requests).toEqual([]);
  expect(await (await studio.local.request(`/charts/${route.id}`)).json()).toEqual(before);
  expect(await studio.local.readFile(path())).toBe(pretty(outside));
});

test('outside writes keep a present selected note and clear a removed selection even when the note returns', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/visualize/annotate' });
  if (!studio.local) throw new Error('Expected a local server.');
  await addTypedNote(studio, {
    kind: 'Text',
    anchors: ['2022-01-01', '300'],
    text: 'Selected note',
  });
  await addTypedNote(studio, { kind: 'Text', anchors: ['2023-01-01', '450'], text: 'Other note' });
  await studio.getByRole('button', { name: 'Add with values', exact: true }).click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const saved = parseProject(await studio.local.readFile(path()));
  const chart = chartOf(saved.spec);
  if (!chart) throw new Error('Expected an annotated chart.');
  const selected = chart.annotations?.find(
    (note) => note.type === 'text' && note.text === 'Selected note',
  );
  if (!selected?.id) throw new Error('Expected the selected note to have an id.');
  await annotationRow(studio, 'Selected note').click();
  const fields = studio.getByRole('textbox', { name: 'Text', exact: true });
  await expect
    .element(annotationRow(studio, 'Selected note'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(fields).toHaveValue('Selected note');
  const kept = {
    ...saved,
    spec: {
      ...chart,
      annotations: [selected],
      chrome: { ...chart.chrome, title: 'Outside kept the selected note' },
    },
  };
  await outsideWrite(studio, kept);
  await expect.element(documentMenu(studio, 'Outside kept the selected note')).toBeVisible();
  await expect
    .element(annotationRow(studio, 'Selected note'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(fields).toHaveValue('Selected note');
  const removed = {
    ...saved,
    spec: {
      ...chart,
      annotations: [],
      chrome: { ...chart.chrome, title: 'Outside removed the selected note' },
    },
  };
  await outsideWrite(studio, removed);
  await expect.element(documentMenu(studio, 'Outside removed the selected note')).toBeVisible();
  await expect.element(studio.getByText('No notes yet.', { exact: true })).toBeVisible();
  await expect.element(fields).not.toBeInTheDocument();
  const returned = {
    ...saved,
    spec: { ...chart, chrome: { ...chart.chrome, title: 'Outside restored both notes' } },
  };
  await outsideWrite(studio, returned);
  await expect.element(documentMenu(studio, 'Outside restored both notes')).toBeVisible();
  await expect
    .element(annotationRow(studio, 'Selected note'))
    .toHaveAttribute('aria-selected', 'false');
  await expect
    .element(annotationRow(studio, 'Other note'))
    .toHaveAttribute('aria-selected', 'false');
  await expect.element(fields).not.toBeInTheDocument();
});

test('an outside reload closes the stale fix preview and shows the reloaded chart', async () => {
  const initial = chartProject('line', {
    title: 'Original chart',
    refine: 0,
    theme: {
      id: 'small-type',
      name: 'Small type',
      config: { fonts: { sizes: { axisTick: 8 } } },
      footer: { attribution: false },
    },
  });
  const studio = await renderStudio({ store: 'local', hash: '#/publish', project: initial });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const check = studio
    .getByRole('region', { name: 'Checks', exact: true })
    .getByRole('listitem')
    .filter({
      hasText: 'Axis labels are smaller than the 12px editorial target.',
    });
  await check.getByRole('button', { name: 'Preview fix', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Review the improvement', exact: true });
  await expect
    .element(dialog.getByRole('button', { name: 'Apply improvement', exact: true }))
    .toBeEnabled();
  await outsideWrite(studio, retitled(initial, 'Outside the fix preview'));
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(documentMenu(studio, 'Outside the fix preview')).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: /Outside the fix preview/ }).first())
    .toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('change made outside the editor');
  // Reopening must compute a fresh preview for the replacement chart.
  await check.getByRole('button', { name: 'Preview fix', exact: true }).click();
  await expect
    .element(dialog.getByRole('button', { name: 'Apply improvement', exact: true }))
    .toBeEnabled();
});

test('a formatting-only outside edit adopts its revision without adding an undo step', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const trace = traceRequests();
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  await trace.start();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const changed = Promise.withResolvers<void>();
  onTestFinished(onLibraryChange(() => changed.resolve()));
  // The file's bytes and revision change while its parsed project remains deeply equal.
  await studio.local.writeFile(path(), JSON.stringify(initial));
  expect((await studio.local.request('/charts')).status).toBe(200);
  await changed.promise;
  await expect
    .poll(() => trace.requests.filter(({ path }) => path === `/_studio/v1/charts/${route.id}`))
    .toEqual([{ method: 'GET', path: `/_studio/v1/charts/${route.id}` }]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await renameDocument(studio, 'Saved after formatting outside');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  expect(await studio.local.readFile(path())).toBe(
    pretty(retitled(initial, 'Saved after formatting outside')),
  );
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Rename to “Saved after formatting outside”');
});

test('an outside edit invalidates an unanswered chart type warning', async () => {
  const project = branchVisits();
  const studio = await renderStudio({ store: 'local', project, hash: '#/visualize/chart-type' });
  const grid = studio.getByRole('grid', { name: 'Parts of a whole', exact: true });
  await grid.getByRole('row', { name: 'Pie', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Pie?' });
  await expect.element(dialog).toBeVisible();
  const newer = retitled(project, 'Attendance revised');
  await outsideWrite(studio, newer);
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(documentMenu(studio, 'Attendance revised')).toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expectTooltip(studio, undo, /^Undo: change made outside the editor$/);
  expect(await studio.local?.readFile(path())).toEqual(pretty(newer));
});

test('a replacement does not inherit the previous source’s annual cadence', async () => {
  const rows = 'year,company,revenue\n2019,Maryland,3\n2021,Maryland,6\n2019,Utah,4\n2021,Utah,9';
  const studio = await renderStudio({ store: 'local', project: refineProject('line', rows) });
  await studio.getByRole('button', { name: 'Check for missing years' }).click();
  await expect.element(studio.getByText('Utah is missing 2020.', { exact: true })).toBeVisible();
  await outsideWrite(studio, refineProject('line', `${rows}\n2020,Utah,5`));
  const check = studio.getByRole('button', { name: 'Check for missing years' });
  await expect.element(check).toHaveAttribute('aria-pressed', 'false');
  await check.click();
  await expect
    .element(studio.getByText('1 of 2 series is missing years.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByText('Maryland is missing 2020.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByText('Utah is missing 2020.', { exact: true }))
    .not.toBeInTheDocument();
});
