/** Viewer mode when another tab holds the open chart's Web Lock. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { recordFor } from '../charts/chart-record';
import { LIBRARY_CHANNEL } from '../charts/library-events';
import { parseProject, serializeProject } from '../core/project';
import { openStore } from '../store/open-store';
import { renderStudio } from '../test/studio';
import { AUTOSAVE_DELAY_MS } from './autosave';
import { documentTrigger, renameDocument, SAMPLE_TITLE } from './document-menu.browser';
import { parseAppRoute } from './routes';

const READ_ONLY_NOTICE = 'This chart is open in another tab.';
const LOCKED_REASON = 'This chart is open in another tab. Close it there first.';
const DROPPED_EDIT = 'This edit was not saved because another tab took over the chart.';

async function holdChartLock(id: string, steal = false): Promise<() => Promise<void>> {
  const acquired = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  const done = navigator.locks
    .request(`openstudio.chart.${id}`, steal ? { steal: true } : {}, () => {
      acquired.resolve();
      return hold.promise;
    })
    .catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      throw error;
    });
  await acquired.promise;
  const release = async () => {
    hold.resolve();
    await done;
  };
  onTestFinished(release);
  return release;
}

async function storedTitle(id: string): Promise<string | undefined> {
  const { store } = await openStore();
  return (await store.get(id))?.meta.title;
}

async function saveTitleInStore(id: string, title: string): Promise<void> {
  const { store } = await openStore();
  const record = await store.get(id);
  if (!record) throw new Error(`Expected chart ${id} in store.`);
  const project = parseProject(record.body);
  const updated = {
    ...project,
    spec: { ...project.spec, chrome: { ...project.spec.chrome, title } },
  };
  await store.put(
    { meta: recordFor(updated, record.meta, Date.now()), body: serializeProject(updated) },
    { expectedRevision: record.meta.revision },
  );
}

test('a chart locked by another tab opens read-only with Take over primary and inert editing regions', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const newChart = studio.getByRole('link', { name: 'New chart', exact: true });
  await expect.element(newChart).toBeVisible();
  const primaryFill = getComputedStyle(await newChart.findElement()).backgroundColor;

  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();

  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();
  const takeOver = studio.getByRole('button', { name: 'Take over', exact: true });
  await expect.element(takeOver).toBeVisible();
  await expect
    .poll(async () => getComputedStyle(await takeOver.findElement()).backgroundColor)
    .toBe(primaryFill);

  const inspector = await studio
    .getByRole('complementary', { name: 'Inspector', includeHidden: true })
    .findElement();
  expect(inspector.closest('[inert]')).not.toBeNull();

  const replay = await studio
    .getByRole('button', { name: 'Replay', exact: true, includeHidden: true })
    .findElement();
  expect(replay.closest('[inert]')).not.toBeNull();

  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  const dataRegion = await studio
    .getByRole('region', { name: 'Data', exact: true, includeHidden: true })
    .findElement();
  expect(dataRegion.closest('[inert]')).not.toBeNull();
});

test('a viewer cannot rename the chart from the document menu', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();

  await documentTrigger(studio).click();
  const name = studio.getByRole('dialog').getByRole('textbox', { name: 'Name', exact: true });
  await expect.element(name).toHaveValue(SAMPLE_TITLE);
  await expect.element(name).toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Duplicate', exact: true }))
    .toBeEnabled();
});

test('Cmd/Ctrl+Z does nothing while the chart is in viewer mode', async () => {
  const studio = await renderStudio();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');

  await renameDocument(studio, 'Edited before lock loss');
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);

  await holdChartLock(route.id, true);
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();

  await studio.userEvent.keyboard('{Control>}z{/Control}');
  await expect
    .element(studio.getByRole('button', { name: 'Edited before lock loss, document menu' }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .not.toBeInTheDocument();
});

test('Take over flushes the other tab, reloads the updated chart, and restores editing', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);

  const channel = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => channel.close());
  channel.addEventListener('message', (event) => {
    const data = event.data as { type?: unknown; id?: unknown } | null;
    if (data?.type !== 'flush' || data.id !== chart.id) return;
    void saveTitleInStore(chart.id, 'Updated before takeover').then(() => {
      channel.postMessage({ type: 'flushed', id: chart.id });
    });
  });

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();

  await studio.getByRole('button', { name: 'Take over', exact: true }).click();
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Updated before takeover, document menu' }))
    .toBeVisible();

  const inspector = await studio.getByRole('complementary', { name: 'Inspector' }).findElement();
  expect(inspector.closest('[inert]')).toBeNull();
  const replay = await studio.getByRole('button', { name: 'Replay', exact: true }).findElement();
  expect(replay.closest('[inert]')).toBeNull();
});

test('losing the chart lock with an edit pending reports it unsaved and never writes it', async () => {
  const studio = await renderStudio();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');

  await renameDocument(studio, 'Saved before lock loss');
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  onTestFinished(() => {
    vi.useRealTimers();
    visibility.mockRestore();
  });

  await renameDocument(studio, 'Unsaved after lock loss');
  await expect.element(status).toMatchTextContent(/^Saving$/);

  await holdChartLock(route.id, true);
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();
  await expect.element(status).toMatchTextContent(/^Not saved$/);
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .toHaveTextContent(`Your changes are not saved in this browser${DROPPED_EDIT}Download project`);

  // As a viewer nothing is scheduled and the hidden-tab and pagehide saves are not listening.
  await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS + 100);
  visibility.mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  vi.useRealTimers();

  // Delete chart flushes before deleting, which reaches the save itself as a viewer.
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Notification', exact: true }))
    .toHaveTextContent(`Could not delete this chart. ${LOCKED_REASON}`);
  expect(await storedTitle(route.id)).toBe('Saved before lock loss');
});

test('leaving the chart frees its lock only after the pending edit is saved', async () => {
  const studio = await renderStudio();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');
  await expect.element(studio.getByRole('button', { name: 'Replay', exact: true })).toBeVisible();

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  await renameDocument(studio, 'Saved on the way out');
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saving$/);

  // Another tab waiting for the chart reads the store the moment the lock is granted.
  const titleWhenGranted = navigator.locks.request(`openstudio.chart.${route.id}`, () =>
    storedTitle(route.id),
  );
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Back to all charts', exact: true }).click();
  expect(await titleWhenGranted).toBe('Saved on the way out');
});

test('releasing the other tab lock promotes the viewer and reloads saved changes', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  const release = await holdChartLock(chart.id);

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();

  await saveTitleInStore(chart.id, 'Saved before owner closed');
  await release();

  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Saved before owner closed, document menu' }))
    .toBeVisible();
  const inspector = await studio.getByRole('complementary', { name: 'Inspector' }).findElement();
  expect(inspector.closest('[inert]')).toBeNull();
});

test('a viewer applying edited JSON keeps the dialog open with the reason and the chart unchanged', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(studio.getByText(READ_ONLY_NOTICE, { exact: true })).toBeVisible();

  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  const json = dialog.getByRole('textbox', { name: 'JSON spec', exact: true });
  const shown = (await json.findElement()) as HTMLTextAreaElement;
  const spec = JSON.parse(shown.value);
  const edited = JSON.stringify({ ...spec, chrome: { ...spec.chrome, title: 'Edited in JSON' } });
  await json.fill(edited);
  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('This chart is open in another tab. Take over to edit here.');
  await expect.element(json).toHaveValue(edited);
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
  expect(await storedTitle(chart.id)).toBe(SAMPLE_TITLE);
});
