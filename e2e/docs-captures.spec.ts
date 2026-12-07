/** Boundary: committed PNGs, real project/backup downloads and layout in the built editor. */
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { downloadBackupZip } from './support/backup';
import { downloadProject } from './support/documentMenu';
import {
  capture,
  captureChart,
  CAPTURE_ROWS,
  CAPTURE_TITLE,
  sourceRows,
} from './support/docs-captures';
import { cell, expectCell } from './support/grid';
import { libraryChart, openLibrary } from './support/library';
import { goToStep, paper } from './support/shell';

test.use({
  viewport: { width: 1280, height: 900 },
  colorScheme: 'light',
  locale: 'en-US',
  timezoneId: 'UTC',
});

const saved = 'where-your-charts-are-saved';
const fix = 'fix-cells-and-columns';

test('Charts list capture shows the saved charts and storage reminder', async ({ page }) => {
  await captureChart(page);
  await openLibrary(page);
  await expect(
    page.getByRole('list', { name: 'Charts', exact: true }).getByRole('link'),
  ).toHaveText([CAPTURE_TITLE, 'Amazon pulls away from its peers']);
  await expect(
    page.getByText('Stored in this browser. Back up to keep them safe.', { exact: true }),
  ).toBeVisible();
  await capture(page, saved, '01-charts-list', [page.getByRole('banner'), page.getByRole('main')]);
});

test('Project and backup captures show controls that download the saved data', async ({ page }) => {
  await captureChart(page);
  await page.getByRole('button', { name: `${CAPTURE_TITLE}, document menu`, exact: true }).click();
  const menu = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('textbox', { name: 'Name', exact: true }) });
  await expect(menu.getByRole('button', { name: 'Download project', exact: true })).toBeVisible();
  await capture(page, saved, '02-download-project', [
    page.getByRole('link', { name: 'OpenStudio', exact: true }),
    page.getByRole('button', { name: `${CAPTURE_TITLE}, document menu`, exact: true }),
    menu,
  ]);
  expect(sourceRows(await downloadProject(page))).toEqual(CAPTURE_ROWS);
  await openLibrary(page);
  await expect(libraryChart(page, CAPTURE_TITLE)).toBeVisible();
  await capture(page, saved, '03-back-up-all', [
    page.getByText('Stored in this browser. Back up to keep them safe.', { exact: true }),
    page.getByRole('button', { name: 'Back up all', exact: true }),
    page.getByRole('button', { name: 'Import projects', exact: true }),
  ]);
  const backup = await downloadBackupZip(page);
  expect(backup.name).toBe('openstudio-backup-2026-12-06.zip');
  const projects = Object.values(unzipSync(backup.bytes)).map((bytes) =>
    JSON.parse(Buffer.from(bytes).toString()),
  );
  const chart = projects.find((project) =>
    project.source?.some((row: Record<string, unknown>) => row.Branch === 'Central'),
  );
  expect(chart, 'Backup includes the complete captured chart').toBeDefined();
  expect(sourceRows(chart)).toEqual(CAPTURE_ROWS);
});

test('Grid captures show cell editing, row and column menus and renaming', async ({ page }) => {
  await captureChart(page);
  await goToStep(page, 'Data');
  const grid = page.getByRole('grid', { name: 'Data editor', exact: true });
  await cell(page, 'Visits', 1).press('Enter');
  const editor = grid.getByRole('textbox', { name: 'Visits, row 1', exact: true });
  await editor.fill('12500');
  await expect(editor).toHaveValue('12500');
  await capture(page, fix, '01-edit-cell', [
    grid.getByRole('columnheader').first(),
    cell(page, 'Note', 3),
  ]);
  await editor.press('Enter');
  await expectCell(page, 'Visits', 1, '12500');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAccessibleDescription(
    'Edit Visits, row 1',
  );
  await cell(page, 'Visits', 1).press('Enter');
  await editor.fill('99999');
  await editor.press('Escape');
  await expectCell(page, 'Visits', 1, '12500');
  expect(sourceRows(await downloadProject(page))).toEqual([
    { ...CAPTURE_ROWS[0], Visits: 12500 },
    ...CAPTURE_ROWS.slice(1),
  ]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Row 2. Open row menu', exact: true }).click();
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([
    'Insert row above',
    'Insert row below',
    'Delete row',
  ]);
  await capture(page, fix, '02-row-menu', [
    grid.getByRole('columnheader').first(),
    cell(page, 'Note', 3),
    page.getByRole('menu'),
  ]);
  await page.keyboard.press('Escape');
  await page
    .getByRole('button', { name: 'Note column, Text. Open column menu', exact: true })
    .click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Text',
    'Number',
    'Date',
    'Smallest first',
    'Largest first',
    'Rename',
    'Hide',
    'Delete',
  ]);
  await capture(page, fix, '03-column-menu', [
    grid.getByRole('columnheader').first(),
    cell(page, 'Note', 3),
    menu,
  ]);
  await menu.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  const rename = page.getByRole('dialog', { name: 'Rename Note', exact: true });
  await rename.getByRole('textbox', { name: 'Column name', exact: true }).fill('Branch note');
  await capture(page, fix, '04-rename-column', [rename]);
  await rename.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAccessibleDescription(
    'Rename Note to Branch note',
  );
  await expectCell(page, 'Branch note', 1, 'Main library');
});

test('Finished chart capture draws the fixed library visits data', async ({ page }) => {
  await captureChart(page);
  await goToStep(page, 'Visualize');
  await expect(paper(page)).toContainText(CAPTURE_TITLE);
  await expect(paper(page)).toContainText('Central');
  expect(sourceRows(await downloadProject(page))).toEqual(CAPTURE_ROWS);
  await page.keyboard.press('Escape');
  await capture(page, 'what-openstudio-is', '01-finished-chart', [paper(page)]);
});
