/** Real browser download and upload round trip for library backup archives. */

import { expect, test } from '@playwright/test';
import { downloadBackupZip, importBackupFiles } from './support/backup';
import { createLibraryChart, libraryChart, openLibrary } from './support/library';

const SAMPLE_TITLE = 'Amazon pulls away from its peers';

test('Back up all downloads a zip that Import projects restores as new charts', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'studio-desktop', 'Runs on studio-desktop');

  await openLibrary(page);
  await createLibraryChart(page, 'Backup round-trip chart', 'country,value\nJapan,84.7\nBrazil,75.8');
  await openLibrary(page);
  await expect(libraryChart(page, SAMPLE_TITLE)).toBeVisible();
  await expect(libraryChart(page, 'Backup round-trip chart')).toBeVisible();
  await expect(page.getByText('2 charts', { exact: true })).toBeVisible();

  const backup = await downloadBackupZip(page);
  expect(backup.name).toMatch(/^openstudio-backup-\d{4}-\d{2}-\d{2}\.zip$/);

  await importBackupFiles(page, [
    { name: backup.name, mimeType: 'application/zip', buffer: backup.bytes },
  ]);

  await expect(page.getByText('Imported 2 charts.', { exact: true })).toBeVisible();
  await expect(page.getByText('4 charts', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('4 charts', { exact: true })).toBeVisible();
  await expect(libraryChart(page, SAMPLE_TITLE)).toHaveCount(2);
  await expect(libraryChart(page, 'Backup round-trip chart')).toHaveCount(2);
});
