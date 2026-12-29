/** Real browser download and upload round trip for library backup archives. */

import { expect, test } from '@playwright/test';
import { downloadBackupZip, importBackupFiles } from './support/backup';
import { createLibraryChart, libraryChart, openLibrary } from './support/library';

const COMPANION_TITLE = 'Backup companion chart';

test('Back up all downloads a zip that Import projects restores as new charts', async ({
  page,
}) => {
  await createLibraryChart(page, COMPANION_TITLE, 'country,value\nCanada,12.5\nMexico,24.1');
  await createLibraryChart(page, 'Backup round-trip chart', 'country,value\nJapan,84.7\nBrazil,75.8');
  await openLibrary(page);
  await expect(libraryChart(page, COMPANION_TITLE)).toBeVisible();
  await expect(libraryChart(page, 'Backup round-trip chart')).toBeVisible();
  await expect(page.getByText('2 charts', { exact: true })).toBeVisible();

  const titles = [COMPANION_TITLE, 'Backup round-trip chart'];
  const originals = await Promise.all(titles.map((title) => libraryChart(page, title).getAttribute('href')));
  const backup = await downloadBackupZip(page);
  expect(backup.name).toMatch(/^openstudio-backup-\d{4}-\d{2}-\d{2}\.zip$/);

  await importBackupFiles(page, [
    { name: backup.name, mimeType: 'application/zip', buffer: backup.bytes },
  ]);
  await page.getByRole('button', { name: 'Import copies', exact: true }).click();

  await expect(page.getByText('Just imported 2 charts', { exact: true })).toBeVisible();
  await expect(page.getByText('4 charts', { exact: true })).toBeVisible();

  await expect(page.getByText('Imported 2 charts.', {exact: true})).toHaveCount(0);
  const added = page.getByRole('list', { name: 'Just imported charts', exact: true });
  const restored = await Promise.all(titles.map((title) =>
    added.getByRole('link', { name: new RegExp(`^${title} · ID `) }).getAttribute('href'),
  ));
  expect(new Set([...originals, ...restored]).size).toBe(4);

  await page.reload();
  await expect(page.getByText('4 charts', { exact: true })).toBeVisible();
  await expect(added).toHaveCount(0);
  for (const [index, title] of titles.entries()) {
    for (const href of [originals[index], restored[index]]) {
      const id = href?.split('/')[2];
      if (!id) throw new Error(`Expected an editor link for ${title}`);
      await expect(libraryChart(page, `${title} · ID ${id.slice(0, 6)}`)).toHaveAttribute('href', `#/chart/${id}/visualize/refine`);
    }
  }
});
