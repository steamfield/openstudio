/** The served folder's theme in the theme editor, Layout and the import dialog: shown once, applied and copied, never changed. */

import { chartProject } from '@openstudio/core/test/generate/charts';
import { chartTheme } from '@openstudio/core/theme/chart-theme';
import { expect, test } from 'vitest';
import { FOLDER_OWNS_THEME } from '../store/folder-theme-store';
import { openThemeStore } from '../store/open-theme-store';
import { house, renderFolder, writeFolderSettings } from '../test/folder-settings.test-support';
import { savedProject } from '../test/opened-chart-id';
import { builtInNames, builtInRows, herald, themeRows } from '../test/theme-editor';
import { upload } from './ImportThemeDialog.test-support';

const SETS_DEFAULT = "This folder's openstudio.json sets the theme for new charts.";
/** A browser theme that happens to have the folder theme's id. */
const twin = { ...herald, id: 'house', name: 'Browser house' };

test('the theme editor lists the folder theme once, read-only, and can only copy or export it', async () => {
  const studio = await renderFolder(
    { theme: house },
    { hash: '#/themes', themes: { stored: [twin, herald], defaultId: 'herald' } },
  );
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('House');
  await expect
    .poll(() => themeRows(studio))
    .toEqual([...builtInRows, 'HeraldNo charts', 'HouseFrom this folder']);
  await expect
    .element(studio.getByText("House comes from this folder's files and opens read-only."))
    .toBeVisible();
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .not.toBeInTheDocument();
  const useForNew = studio.getByRole('checkbox', { name: 'Use for new charts' });
  await expect.element(useForNew).toBeChecked();
  await expect.element(useForNew).toBeDisabled();
  await expect.element(studio.getByText(SETS_DEFAULT, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'House, theme menu', exact: true }).click();
  await expect
    .element(studio.getByRole('menuitem', { name: 'Export theme', exact: true }))
    .toBeEnabled();
  const remove = studio.getByRole('menuitem', { name: /^Delete theme/ });
  await expect.element(remove).toHaveAttribute('aria-disabled', 'true');
  await expect.element(remove).toHaveTextContent(`Delete theme…${FOLDER_OWNS_THEME}`);
  await studio.userEvent.keyboard('{Escape}');
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Copy of House');
  const { themes } = await openThemeStore();
  expect((await themes.list()).map(({ meta }) => meta.name).sort()).toEqual([
    'Browser house',
    'Copy of House',
    'Herald',
  ]);
});

test('open theme lists follow the folder file', async () => {
  const studio = await renderFolder(
    { theme: house },
    { hash: '#/visualize/layout', project: chartProject('line', { refine: 0 }) },
  );
  const rows = () =>
    studio
      .getByRole('grid', { name: 'Theme', exact: true })
      .getByRole('row')
      .elements()
      .slice(builtInNames.length)
      .map((row) => row.textContent);
  await expect.poll(rows).toEqual(['HouseDefault for new charts · From this folder']);
  const before = await savedProject();
  await writeFolderSettings(studio.local, { theme: { ...house, id: 'annex', name: 'Annex' } });
  await expect.poll(rows).toEqual(['AnnexDefault for new charts · From this folder']);
  await writeFolderSettings(studio.local, {});
  await expect.poll(rows).toEqual([]);
  expect(await savedProject()).toEqual(before);
});

test('Layout applies the folder theme and refuses another default while the folder sets one', async () => {
  const studio = await renderFolder(
    { theme: house },
    { hash: '#/visualize/layout', project: chartProject('line', { refine: 0 }) },
  );
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await section.getByRole('row', { name: /^House/ }).click();
  await expect
    .poll(async () => chartTheme(await savedProject()).ref)
    .toEqual({ id: 'house', name: 'House' });
  const wire = section.getByRole('row', { name: 'Wire', exact: true });
  await wire.getByRole('button').click();
  await studio.getByRole('menuitem', { name: 'Use for new charts', exact: true }).click();
  await expect.element(section.getByRole('alert')).toHaveTextContent(SETS_DEFAULT);
  expect(await (await openThemeStore()).themes.getDefaultId()).toBeNull();
});

test.each([
  [
    'changed',
    { ...house, name: 'New house' },
    "“New house” has the same id as this folder's theme. Only the folder's file can replace it.",
  ],
  ['same', house, "“House” is already this folder's theme."],
] as const)(
  'importing a %s copy of the folder theme says why it is not replaced',
  async (_name, theme, words) => {
    const studio = await renderFolder({ theme: house }, { hash: '#/themes' });
    await studio.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = await upload(studio, theme);
    await expect.element(dialog.getByText(words, { exact: true })).toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Replace', exact: true }))
      .not.toBeInTheDocument();
  },
);
