/** Boundary: committed PNGs, real project/backup downloads and layout in the built editor. */
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { downloadBackupZip } from './support/backup';
import { downloadProject } from './support/documentMenu';
import {
  capture,
  captureChart,
  CAPTURE_ROWS,
  CAPTURE_TITLE,
  embedFileListing,
  sourceRows,
} from './support/docs-captures';
import { folderOf } from './support/embed';
import { choose, downloadOf, textOf } from './support/fixtures';
import { cell, expectCell } from './support/grid';
import { libraryChart, openLibrary } from './support/library';
import { goToStep, paper } from './support/shell';

test.use({
  viewport: { width: 1280, height: 900 },
  colorScheme: 'light',
  reducedMotion: 'reduce',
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

test('Assistant setup capture offers all three connection paths without contacting a provider', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('The capture needs the built editor origin.');
  const origin = new URL(baseURL).origin;
  const outsideRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) outsideRequests.push(request.url());
  });
  await captureChart(page);
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Assistant', exact: true });
  await expect(
    panel.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }),
  ).toBeVisible();
  for (const name of ['Sign in with OpenRouter', 'Paste a key', 'Use an endpoint'])
    await expect(panel.getByRole('button', { name, exact: true })).toBeVisible();
  await capture(page, 'ask-the-assistant', '01-connect-a-provider', [
    panel.getByRole('heading', { name: 'Ask for a change in plain words', exact: true }),
    panel.getByRole('button', { name: 'Use an endpoint', exact: true }),
  ]);
  expect(outsideRequests).toEqual([]);
});

test('Bar captures show the open Highlighted bar select and Highlight color picker', async ({
  page,
}) => {
  await captureChart(page);
  await goToStep(page, 'Visualize');
  await page.getByRole('tab', { name: 'Refine', exact: true }).click();
  await choose(page, 'Color by', 'Highlight');
  await page
    .getByText('Color by', { exact: true })
    .evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await page.getByRole('button', { name: /Highlighted bar$/ }).click();
  await expect(page.getByRole('listbox').getByRole('option')).toHaveText([
    'Central',
    'East',
    'West',
  ]);
  await capture(page, 'highlight-and-color', '01-highlighted-bar', [
    page.getByText('Color by', { exact: true }),
    page.getByText('Highlighted bar', { exact: true }),
    page.getByRole('radiogroup', { name: 'Color by', exact: true }),
    page.getByRole('button', { name: /Highlighted bar$/ }),
    page.getByRole('listbox'),
    page.getByRole('textbox', { name: 'Highlight color', exact: true }),
  ]);
  await page.getByRole('option', { name: 'East', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAccessibleDescription(
    'Highlight East',
  );
  const color = page.getByRole('textbox', { name: 'Highlight color', exact: true });
  await color.fill('#1d4e89');
  await color.press('Enter');
  await expect(color).toHaveValue('#1d4e89');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAccessibleDescription(
    'Set the highlight color to #1d4e89',
  );
  await page.getByRole('button', { name: 'Highlight color, #1d4e89', exact: true }).click();
  await capture(page, 'highlight-and-color', '02-highlight-color', [
    page.getByText('Color by', { exact: true }),
    page.getByText('Highlighted bar', { exact: true }),
    page.getByText('Highlight color', { exact: true }),
    page.getByRole('button', { name: /Highlighted bar$/ }),
    page.getByRole('dialog', { name: 'Highlight color', exact: true }),
    color,
  ]);
});

test('House theme captures show duplication, editing, saving and updating an existing chart', async ({
  page,
}) => {
  const slug = 'make-your-house-theme';
  const name = 'Cedar County';
  await captureChart(page);
  await goToStep(page, 'Visualize');
  await page.getByRole('tab', { name: 'Layout', exact: true }).click();
  await page.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await expect(page.getByRole('grid', { name: 'Themes', exact: true }).getByRole('row')).toHaveText(
    BUILT_IN_THEMES.map(({ name }) => `${name}Built in`),
  );
  await expect(
    page
      .getByRole('region', { name: 'Line preview', exact: true })
      .getByRole('img', { name: /Line chart showing Amazon pulls away from its peers/ }),
  ).toBeVisible();
  await capture(page, slug, '01-themes-list');
  const settings = page.getByRole('complementary', { name: 'Theme settings', exact: true });
  const notice = settings.getByText('Clarity is built in and opens read-only.', { exact: true });
  const duplicate = settings.getByRole('button', { name: 'Duplicate to edit', exact: true });
  await expect(settings.getByRole('textbox', { name: 'Name', exact: true })).toBeDisabled();
  await capture(page, slug, '02-duplicate-to-edit', [notice, duplicate]);
  await duplicate.click();
  await expect(page).toHaveURL(/#\/themes\/copy-of-clarity\?/);
  // Reopen the saved copy before editing, across the duplicate's route transition.
  await page.reload();
  await expect(settings.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
    'Copy of Clarity',
  );
  await settings.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await settings.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect(settings.getByRole('button', { name: 'Save theme', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await page
    .getByRole('grid', { name: 'Theme', exact: true })
    .getByRole('row', { name: `${name} Yours`, exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAccessibleDescription(
    `Apply theme “${name}”`,
  );
  const before = await downloadProject(page);
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Edit themes', exact: true }).click();
  const titleSize = settings.getByRole('textbox', { name: 'Title size', exact: true });
  await titleSize.fill('28');
  await titleSize.press('Enter');
  await expect(titleSize).toHaveValue('28');
  await settings
    .getByRole('textbox', { name: 'Axis labels size', exact: true })
    .scrollIntoViewIfNeeded();
  await capture(page, slug, '03-typography', [
    settings.getByRole('button', { name: /^Typography / }),
    settings.getByRole('textbox', { name: 'Axis labels size', exact: true }),
  ]);
  await settings.getByRole('button', { name: /^Typography / }).click();
  await settings.getByRole('button', { name: 'Paste hex values', exact: true }).click();
  const paste = page.getByRole('dialog', { name: 'Paste hex values', exact: true });
  await paste
    .getByRole('textbox', { name: 'Hex values', exact: true })
    .fill('#1d4e89 #a64620 #4b6b38');
  await paste.getByRole('button', { name: 'Use colors', exact: true }).click();
  await expect
    .poll(() =>
      settings
        .getByRole('textbox', { name: /^Color \d+$/ })
        .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value)),
    )
    .toEqual(['#1d4e89', '#a64620', '#4b6b38']);
  await settings
    .getByRole('button', { name: /^Colors / })
    .evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await capture(page, slug, '04-colors', [
    settings.getByRole('button', { name: /^Colors / }),
    settings.getByText(
      'Drag a handle to reorder. With the keyboard: Enter, then the arrow keys, then Enter.',
      { exact: true },
    ),
  ]);
  await settings.getByRole('button', { name: /^Colors / }).click();
  await settings.getByRole('textbox', { name: 'Name', exact: true }).scrollIntoViewIfNeeded();
  await expect(settings.getByRole('button', { name: 'Save theme', exact: true })).toBeEnabled();
  await capture(page, slug, '05-save-theme', [
    settings.getByText(/After you save, charts using Cedar County show/),
    settings.getByRole('button', { name: 'Save theme', exact: true }),
  ]);
  await settings.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect(settings.getByRole('button', { name: 'Save theme', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: `${name}, theme menu`, exact: true }).click();
  const themeDownload = await downloadOf(page, () =>
    page.getByRole('menuitem', { name: 'Export theme', exact: true }).click(),
  );
  expect(await themeDownload.failure()).toBeNull();
  const exported = JSON.parse(await textOf(themeDownload));
  expect(themeDownload.suggestedFilename()).toBe(`${exported.id}.theme.json`);
  const expectedConfig = structuredClone(before.spec.theme);
  expectedConfig.fonts.sizes.title = 28;
  expectedConfig.chrome.title.fontSize = 28;
  expectedConfig.colors.categorical = ['#1d4e89', '#a64620', '#4b6b38'];
  delete expectedConfig.colors.categoricalFill;
  expect(exported).toEqual({
    format: 'openstudio-theme',
    version: 1,
    id: before.theme.ref.id,
    name,
    config: expectedConfig,
    fonts: [],
    footer: { attribution: true },
  });
  const usage = settings.getByRole('region', { name: 'Theme chart usage', exact: true });
  await expect(usage).toHaveText('1 chartApply to all charts');
  await capture(page, slug, '06-apply-to-all-charts', [
    usage,
    settings.getByRole('group', { name: 'Theme name', exact: true }),
  ]);
  await usage.getByRole('button', { name: 'Apply to all charts', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: `Apply ${name} to 1 chart?`, exact: true });
  await expect(confirm).toHaveText(
    `Apply ${name} to 1 chart?The theme replaces custom chart colors. Charts open in another tab are skipped. This can’t be undone from the chart.CancelApply to charts`,
  );
  await confirm.getByRole('button', { name: 'Apply to charts', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Theme application results', exact: true }),
  ).toHaveText('Updated 1 chart.');
  await page.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  expect(await downloadProject(page)).toEqual({
    ...before,
    spec: { ...before.spec, theme: expectedConfig },
  });
});

test('Embed captures list the downloaded ZIP entries and show the real Test locally page', async ({
  page,
  context,
}) => {
  await captureChart(page);
  await goToStep(page, 'Publish');
  await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const download = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Download embed', exact: true }).click(),
  );
  const { files, slug } = await folderOf(download);
  const manifestResponse = await page.request.get(new URL('embed/files.json', page.url()).href);
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json();
  const entries = [...files.keys()].map((entry) => entry.slice(1)).sort();
  expect(entries).toEqual(
    [
      'index.html',
      'embed.js',
      'fallback.png',
      'fonts/fonts.css',
      'fonts/font-1.woff2',
      'fonts/font-2.woff2',
      ...manifest.files
        .filter((file: { path: string }) => file.path.startsWith('runtime/'))
        .map((file: { path: string }) => file.path),
    ]
      .map((entry) => `${slug}/${entry}`)
      .sort(),
  );
  const listing = await context.newPage();
  await embedFileListing(listing, download.suggestedFilename(), entries);
  await capture(listing, 'embed-on-your-site', '01-downloaded-folder', [listing.getByRole('main')]);
  await listing.close();
  const [preview] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Test locally', exact: true }).click(),
  ]);
  await expect(preview).toHaveURL(/^blob:/);
  await expect(preview).toHaveTitle(CAPTURE_TITLE);
  await expect(preview.getByText(CAPTURE_TITLE, { exact: true })).toBeVisible();
  await expect(preview.getByRole('img', { name: /chart showing/ })).toBeVisible();
  await capture(preview, 'embed-on-your-site', '02-test-locally', [
    preview.getByRole('img', { name: /chart showing/ }),
    preview.getByRole('link', { name: 'OpenChart', exact: true }),
  ]);
  await preview.close();
});
