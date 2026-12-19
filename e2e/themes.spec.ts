import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { expect, test } from '@playwright/test';
import { bytesOf, downloadOf } from './support/fixtures';
import { openLibrary } from './support/library';
import { goToStep, openEditor, paper } from './support/shell';

// Boundary: a real reload. The default theme must come back from IndexedDB on a fresh page load,
// not from state the first page load still holds.
test('the default theme set in Layout applies to a chart pasted after a real reload', async ({ page }) => {
  await openEditor(page, '#/visualize/layout');
  const list = page.getByRole('grid', { name: 'Theme', exact: true });
  await page.getByRole('button', { name: 'More for Broadsheet', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Use for new charts', exact: true }).click();
  await expect(list.getByRole('row', { name: 'Broadsheet Default for new charts', exact: true })).toBeVisible();

  await page.reload();
  await openLibrary(page);
  await page.getByRole('link', { name: 'New chart', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your data', exact: true }).fill('country,value\nJapan,84.7\nBrazil,75.8');
  await page.getByRole('button', { name: 'Create chart', exact: true }).click();
  await goToStep(page, 'Visualize');
  await page.getByRole('tab', { name: 'Layout', exact: true }).click();

  const rows = page.getByRole('grid', { name: 'Theme', exact: true }).getByRole('row');
  await expect(rows).toHaveText(BUILT_IN_THEMES.map(({ name }) =>
    name === 'Broadsheet' ? 'BroadsheetIn use · Default for new charts' : name,
  ));
  await expect(page.getByRole('row', { name: /^Broadsheet/ })).toHaveAttribute('aria-selected', 'true');
  const title = paper(page).getByText('What does your data show?', { exact: true });
  await expect.poll(() => title.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Source Serif 4');
});

const builtIns = BUILT_IN_THEMES.map(({ name }) => `${name}Built in`);

// Boundaries: a real reload, then a real theme file download imported into a fresh browser profile.
// The theme must come back from IndexedDB, and the exported file must carry the whole saved theme.
test('a theme saved in the editor survives a reload and its exported file imports in a fresh profile', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('./#/themes/clarity');
  await page.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect(page).toHaveURL(/#\/themes\/copy-of-clarity$/);
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  const first = page.getByRole('textbox', { name: 'Color 1', exact: true });
  await expect(name).toHaveValue('Copy of Clarity');
  await expect(first).not.toHaveValue('#123456');
  await name.fill('Herald');
  await first.fill('#123456');
  await first.press('Tab');
  await page.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeHidden();

  await page.reload();
  const rows = page.getByRole('grid', { name: 'Themes', exact: true }).getByRole('row');
  await expect(rows).toHaveText([...builtIns, 'HeraldNo charts']);
  await expect(name).toHaveValue('Herald');
  await expect(first).toHaveValue('#123456');

  await page.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  const download = await downloadOf(page, () =>
    page.getByRole('menuitem', { name: 'Export theme', exact: true }).click(),
  );
  const file = { name: download.suggestedFilename(), bytes: await bytesOf(download) };
  // Editing the palette drops the fill palette so fills follow the new strokes (ColorsSection).
  const [clarity] = BUILT_IN_THEMES;
  const [, ...rest] = clarity.config.colors?.categorical ?? [];
  expect(file.name).toBe('copy-of-clarity.theme.json');
  expect(JSON.parse(file.bytes.toString())).toEqual({
    ...clarity,
    id: 'copy-of-clarity',
    name: 'Herald',
    config: { ...clarity.config, colors: { ...clarity.config.colors, categorical: ['#123456', ...rest], categoricalFill: undefined } },
  });

  const context = await browser.newContext({ baseURL });
  try {
    const fresh = await context.newPage();
    await fresh.goto('./#/themes');
    const freshRows = fresh.getByRole('grid', { name: 'Themes', exact: true }).getByRole('row');
    await expect(freshRows).toHaveText(builtIns);
    await fresh.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = fresh.getByRole('dialog', { name: 'Import theme', exact: true });
    const [chooser] = await Promise.all([
      fresh.waitForEvent('filechooser'),
      dialog.getByRole('button', { name: 'Choose a file', exact: true }).click(),
    ]);
    await chooser.setFiles({ name: file.name, mimeType: 'application/json', buffer: file.bytes });
    await dialog.getByRole('button', { name: 'Import theme', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(freshRows).toHaveText([...builtIns, 'HeraldNo charts']);
    await freshRows.filter({ hasText: 'Herald' }).click();
    await expect(fresh.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Herald');
    await expect(fresh.getByRole('textbox', { name: 'Color 1', exact: true })).toHaveValue('#123456');
  } finally {
    await context.close();
  }
});
