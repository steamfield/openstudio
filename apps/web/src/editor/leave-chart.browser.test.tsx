/** Leaving a chart for the library saves what is still unsaved, or says on the library that it could not. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, test } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { holdAutosave, runPendingAutosave, saveStatus } from '../test/autosave';
import { storedTitle } from '../test/chart-lock';
import {
  captureProjectDownload,
  documentTrigger,
  renameDocument,
  SAMPLE_TITLE,
} from '../test/document-menu';
import { failChartWrites, holdChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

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
