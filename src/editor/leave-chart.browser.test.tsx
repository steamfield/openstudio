/** Leaving a chart for the library saves what is still unsaved, or says on the library that it could not. */

import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { failChartWrites, restoreChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { documentTrigger, renameDocument, SAMPLE_TITLE } from './document-menu.browser';
import { parseAppRoute } from './routes';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function storedTitle(id: string): Promise<string | undefined> {
  const { store } = await openStore();
  return (await store.get(id))?.meta.title;
}

/** Opens the seeded chart, then renames it while the browser refuses chart writes. */
async function renameWithFailedSave(title: string): Promise<{ studio: Studio; id: string }> {
  const studio = await renderStudio();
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
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
}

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
