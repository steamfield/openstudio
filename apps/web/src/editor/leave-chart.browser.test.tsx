/** Leaving a chart for the library saves what is still unsaved, or says on the library that it could not. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { afterEach, expect, onTestFinished, test } from 'vitest';
import { dismissAppNotice } from '../app/notices';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { holdChartLock, storedTitle } from '../test/chart-lock';
import {
  captureProjectDownload,
  documentMenu,
  documentTrigger,
  renameDocument,
  SAMPLE_TITLE,
} from '../test/document-menu';
import { network } from '../test/network/browser';
import { holdStudioRequest } from '../test/network/studio-server';
import { openedChartId } from '../test/opened-chart-id';
import { failChartWrites, holdChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

// A failed save's file is held for the life of the page, so one left on the library screen would
// still protect refresh in the next test.
afterEach(dismissAppNotice);

/** Opens the seeded chart, then renames it while the browser refuses chart writes. */
async function renameWithFailedSave(
  title: string,
  charts: Parameters<typeof renderStudio>[0] = {},
): Promise<{ studio: Studio; id: string }> {
  const studio = await renderStudio(charts);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected the seeded chart to be open.');
  const status = studio.getByRole('banner').getByRole('status');
  await expect.element(status).toMatchTextContent(/^Saved$/);
  failChartWrites();
  await renameDocument(studio, title);
  await expect.element(status).toMatchTextContent(/^Not saved$/);
  return { studio, id: route.id };
}

/** The stored id of the chart titled `title`. */
async function chartIdOf(title: string): Promise<string> {
  const { store } = await openStore();
  const chart = (await store.list()).find((entry) => entry.title === title);
  if (!chart) throw new Error(`Expected ${title} in the library.`);
  return chart.id;
}

/** Holds the open local chart's writes before they reach the server; returns their release. */
function holdOpenChartWrites(): () => void {
  const released = Promise.withResolvers<void>();
  onTestFinished(() => released.resolve());
  network.use(holdStudioRequest(`/charts/${openedChartId()}`, released.promise, { method: 'PUT' }));
  return released.resolve;
}

async function dismissNotice(studio: Studio): Promise<void> {
  const dismiss = studio.getByRole('button', { name: 'Dismiss notification', exact: true });
  await dismiss.click();
  await expect.element(dismiss).not.toBeInTheDocument();
}

async function backToAllCharts(studio: Studio): Promise<void> {
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Back to all charts', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
}

function canLeave() {
  return window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}

test('refresh asks before losing an edit during the autosave delay and stops asking once saved', async () => {
  const studio = await renderStudio();
  expect(canLeave()).toBe(true);
  holdAutosave();
  await renameDocument(studio, 'Saving before refresh');
  expect(canLeave()).toBe(false);
  await runPendingAutosave(studio);
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  expect(canLeave()).toBe(true);
});

test('refresh in the library protects an edit until the final write succeeds', async () => {
  const studio = await renderStudio();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  const release = await holdChartWrites();
  await renameDocument(studio, 'Still saving');
  await backToAllCharts(studio);
  expect(canLeave()).toBe(false);
  await release();
  await expect.poll(canLeave).toBe(true);
});

test('going back to the library saves an edit whose autosave failed', async () => {
  const { studio, id } = await renameWithFailedSave('Saved on the way back');
  restoreChartWrites();

  await backToAllCharts(studio);
  await expect.poll(() => storedTitle(id)).toBe('Saved on the way back');

  await studio.getByRole('link', { name: 'Saved on the way back', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Saved on the way back, document menu' }))
    .toBeVisible();
});

test('the library says so when the last write on the way back fails', async () => {
  const { studio, id } = await renameWithFailedSave('Lost on the way back');

  await backToAllCharts(studio);
  await expect
    .element(
      studio.getByText('Your latest edits to Lost on the way back were not saved.', {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(await storedTitle(id)).toBe(SAMPLE_TITLE);
});

test('the library offers the unsaved project for download when the last write fails', async () => {
  const { studio } = await renameWithFailedSave('Lost on the way back');
  const files = captureProjectDownload();

  await backToAllCharts(studio);
  await studio.getByRole('button', { name: 'Download project', exact: true }).click();

  await expect.poll(() => files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Lost on the way back');
  expect(canLeave()).toBe(false);
  await studio.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Download project' }))
    .not.toBeInTheDocument();
  expect(canLeave()).toBe(true);
});

test('leaving for another chart with a failed last write tells the next library screen', async () => {
  const { studio } = await renameWithFailedSave('Lost on the way across', {
    charts: [chartProject('column', { title: 'Other chart' })],
  });
  const { store } = await openStore();
  const other = (await store.list()).find(({ title }) => title === 'Other chart');
  if (!other) throw new Error('Expected the other chart in the library.');

  location.hash = `#/chart/${other.id}/visualize/refine`;
  await expect
    .element(studio.getByRole('button', { name: 'Other chart, document menu' }))
    .toBeVisible();
  await backToAllCharts(studio);

  await expect
    .element(
      studio.getByText('Your latest edits to Lost on the way across were not saved.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Download project', exact: true }))
    .toBeVisible();
});

test('refresh while the next chart opens protects the last write of the one left behind', async () => {
  const studio = await renderStudio({ charts: [chartProject('column', { title: 'Other chart' })] });
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  const other = await chartIdOf('Other chart');
  const release = await holdChartWrites();
  await renameDocument(studio, 'Still saving');
  location.hash = `#/chart/${other}/visualize/refine`;
  await expect
    .element(studio.getByRole('button', { name: 'Still saving, document menu' }))
    .not.toBeInTheDocument();
  expect(canLeave()).toBe(false);
  await release();
  await expect
    .element(studio.getByRole('button', { name: 'Other chart, document menu' }))
    .toBeVisible();
  await expect.poll(canLeave).toBe(true);
});

test('refresh stays protected until every chart left behind has finished saving', async () => {
  const studio = await renderStudio({
    store: 'local',
    project: chartProject('column', { title: 'First chart' }),
    charts: [chartProject('column', { title: 'Second chart' })],
  });
  await expect.element(documentMenu(studio, 'First chart')).toBeVisible();
  const second = await chartIdOf('Second chart');
  const releaseFirst = holdOpenChartWrites();
  await renameDocument(studio, 'First renamed');
  location.hash = `#/chart/${second}/visualize/refine`;
  await expect.element(documentMenu(studio, 'Second chart')).toBeVisible();
  const releaseSecond = holdOpenChartWrites();
  await renameDocument(studio, 'Second renamed');
  await backToAllCharts(studio);
  expect(canLeave()).toBe(false);

  releaseFirst();
  await expect
    .element(studio.getByRole('link', { name: 'First renamed', exact: true }))
    .toBeVisible();
  expect(canLeave()).toBe(false);

  releaseSecond();
  await expect
    .element(studio.getByRole('link', { name: 'Second renamed', exact: true }))
    .toBeVisible();
  await expect.poll(canLeave).toBe(true);
});

test('a file held for the library protects refresh on every screen until it is dismissed', async () => {
  const { studio } = await renameWithFailedSave('Lost on the way across', {
    charts: [chartProject('column', { title: 'Other chart' })],
  });
  location.hash = `#/chart/${await chartIdOf('Other chart')}/visualize/refine`;
  await expect.element(documentMenu(studio, 'Other chart')).toBeVisible();
  expect(canLeave()).toBe(false);

  await backToAllCharts(studio);
  const download = studio.getByRole('button', { name: 'Download project', exact: true });
  await expect.element(download).toBeVisible();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'New chart', exact: true }))
    .toBeVisible();
  expect(canLeave()).toBe(false);

  history.back();
  await expect.element(download).toBeVisible();
  await dismissNotice(studio);
  expect(canLeave()).toBe(true);
});

test('Back to an older notice with the same words offers no dismissed file and leaves refresh alone', async () => {
  const { studio } = await renameWithFailedSave('Lost twice');
  const lost = studio.getByText('Your latest edits to Lost twice were not saved.', { exact: true });
  const download = studio.getByRole('button', { name: 'Download project', exact: true });
  await backToAllCharts(studio);
  await expect.element(download).toBeVisible();

  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(documentMenu(studio, SAMPLE_TITLE)).toBeVisible();
  await renameDocument(studio, 'Lost twice');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  await backToAllCharts(studio);
  await expect.element(download).toBeVisible();
  await dismissNotice(studio);
  expect(canLeave()).toBe(true);

  history.back();
  await expect.element(documentMenu(studio, SAMPLE_TITLE)).toBeVisible();
  history.back();
  await expect.element(lost).toBeVisible();
  await expect.element(download).not.toBeInTheDocument();
  expect(canLeave()).toBe(true);
});

test('deleting and restoring a chart keeps the unsaved file until dismissal', async () => {
  const { studio } = await renameWithFailedSave('Lost before a deletion');
  await backToAllCharts(studio);
  const download = studio.getByRole('button', { name: 'Download project', exact: true });
  await expect.element(download).toBeVisible();
  expect(canLeave()).toBe(false);
  restoreChartWrites();

  await studio.getByRole('button', { name: `Actions for ${SAMPLE_TITLE}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  const lost = 'Your latest edits to Lost before a deletion were not saved.';
  await expect
    .element(studio.getByText(`Deleted ${SAMPLE_TITLE}. ${lost}`, { exact: true }))
    .toBeVisible();
  await expect.element(download).toBeVisible();
  expect(canLeave()).toBe(false);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(studio.getByText(lost, { exact: true })).toBeVisible();
  await expectRecovery(studio, 'Lost before a deletion');
});

async function expectRecovery(studio: Studio, title: string) {
  const files = captureProjectDownload();
  await studio.getByRole('button', { name: 'Download project', exact: true }).click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe(title);
  expect(canLeave()).toBe(false);
  await dismissNotice(studio);
  expect(canLeave()).toBe(true);
}

test('a failed open keeps the file from the previous chart available', async () => {
  const { studio } = await renameWithFailedSave('Last draft', {
    charts: [chartProject('column', { title: 'Other chart' })],
  });
  location.hash = `#/chart/${await chartIdOf('Other chart')}/visualize/refine`;
  await expect.element(documentMenu(studio, 'Other chart')).toBeVisible();
  const lost = 'Your latest edits to Last draft were not saved.';
  await expect.poll(() => history.state?.message).toBe(lost);
  location.hash = '#/chart/missing/data';
  await expect
    .element(studio.getByText(`That chart is not in this browser. ${lost}`, { exact: true }))
    .toBeVisible();
  await expectRecovery(studio, 'Last draft');
});

test('Back to a stale failed save offers the new project after a reload lost the old file', async () => {
  const studio = await renderStudio({ hash: '#/' });
  history.replaceState({ message: 'Your latest edits to Previous were not saved.' }, '');
  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(documentMenu(studio, SAMPLE_TITLE)).toBeVisible();
  failChartWrites();
  await renameDocument(studio, 'New draft');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  history.back();
  await expect
    .element(studio.getByText('Your latest edits to New draft were not saved.', { exact: true }))
    .toBeVisible();
  await expectRecovery(studio, 'New draft');
});

test('Back to a deletion still offers the guarded file and Undo', async () => {
  const studio = await renderStudio({
    hash: '#/',
    charts: [chartProject('column', { title: 'Other chart' })],
  });
  await studio.getByRole('button', { name: 'Actions for Other chart', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect.element(studio.getByText('Deleted Other chart.', { exact: true })).toBeVisible();
  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(documentMenu(studio, SAMPLE_TITLE)).toBeVisible();
  failChartWrites();
  await renameDocument(studio, 'Draft before Back');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  await backToAllCharts(studio);
  await expect
    .element(studio.getByRole('button', { name: 'Download project', exact: true }))
    .toBeVisible();
  restoreChartWrites();
  history.back();
  await expect.element(documentMenu(studio, SAMPLE_TITLE)).toBeVisible();
  history.back();
  await expect
    .element(
      studio.getByText(
        'Deleted Other chart. Your latest edits to Draft before Back were not saved.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await expectRecovery(studio, 'Draft before Back');
});

test('a fresh link to the library offers the file that is still blocking reload', async () => {
  const { studio } = await renameWithFailedSave('Unsaved project');
  const download = studio.getByRole('button', { name: 'Download project', exact: true });
  await backToAllCharts(studio);
  await expect.element(download).toBeVisible();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'New chart', exact: true }))
    .toBeVisible();
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  expect(canLeave()).toBe(false);
  await expect.element(download).toBeVisible();
  const files = captureProjectDownload();
  await download.click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Unsaved project');
  await dismissNotice(studio);
  expect(canLeave()).toBe(true);
});

test('returning with another failed save offers the latest file and its own title', async () => {
  const { studio } = await renameWithFailedSave('First attempt');
  await backToAllCharts(studio);
  const download = studio.getByRole('button', { name: 'Download project', exact: true });
  await expect.element(download).toBeVisible();
  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect.element(documentMenu(studio, SAMPLE_TITLE)).toBeVisible();
  await renameDocument(studio, 'Second attempt');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Not saved$/);
  await backToAllCharts(studio);
  await expect
    .element(
      studio.getByText('Your latest edits to Second attempt were not saved.', { exact: true }),
    )
    .toBeVisible();
  const files = captureProjectDownload();
  await download.click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['openchart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Second attempt');
  await dismissNotice(studio);
  expect(canLeave()).toBe(true);
});

test('a save that fails after library deletion explains what the download preserves', async () => {
  const studio = await renderStudio({
    store: 'local',
    project: chartProject('column', { title: 'Pending deletion' }),
  });
  await expect.element(documentMenu(studio, 'Pending deletion')).toBeVisible();
  const release = holdOpenChartWrites();
  await renameDocument(studio, 'Unsaved title');
  await backToAllCharts(studio);
  await studio.getByRole('button', { name: 'Actions for Pending deletion', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Delete chart', exact: true }).click();
  await expect
    .element(studio.getByText('Deleted Pending deletion.', { exact: true }))
    .toBeVisible();
  release();
  await expect
    .element(
      studio.getByText(
        'Deleted Pending deletion. Your latest edits to Unsaved title were not saved.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await expectRecovery(studio, 'Unsaved title');
});

test('leaving after lock loss keeps the unsaved project available in the library', async () => {
  const { studio, id } = await renameWithFailedSave('Stranded title');
  await holdChartLock(id, true);
  await expect.element(studio.getByText('This chart is open in another tab.')).toBeVisible();
  restoreChartWrites();
  await backToAllCharts(studio);
  await expect
    .element(
      studio.getByText('Your latest edits to Stranded title were not saved.', { exact: true }),
    )
    .toBeVisible();
  expect(canLeave()).toBe(false);
  const files = captureProjectDownload();
  await studio.getByRole('button', { name: 'Download project', exact: true }).click();
  await expect.poll(() => files.length).toBe(1);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Stranded title');
  expect(await storedTitle(id)).toBe(SAMPLE_TITLE);
  await dismissNotice(studio);
  expect(canLeave()).toBe(true);
});
