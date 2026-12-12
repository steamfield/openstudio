/** Exercises importing a theme into Layout: missing themes, collisions, replacing, copying and the charts a replacement affects. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { expect, test } from 'vitest';
import { openThemeStore } from '../store/open-theme-store';
import { renderStudio } from '../test/studio';
import { saveTheme } from '../themes/theme-library';
import { changed, herald, openMissing, upload } from './ImportThemeDialog.test-support';

test('a missing theme can be imported into Layout', async () => {
  const herald = { ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), herald),
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .toBeVisible();
  await section.getByRole('button', { name: 'Import theme', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Import theme', exact: true });
  await expect
    .element(
      dialog.getByText('Choose a theme file exported from OpenStudio. Its fonts come with it.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await upload(studio, herald);
  await dialog.getByRole('button', { name: 'Import theme', exact: true }).click();
  await expect
    .element(studio.getByRole('row', { name: 'Herald In use · Yours', exact: true }))
    .toBeVisible();
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .not.toBeInTheDocument();
  expect(
    section
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['Clarity', 'Broadsheet', 'Wire', 'High contrast', 'HeraldIn use · Yours']);
});

test('collision offers replacement and copying, and replace updates the stored theme', async () => {
  const studio = await openMissing([herald]);
  const dialog = await upload(studio, changed);
  await expect
    .element(
      dialog.getByText('“Changed Herald” is already in this browser with different settings.', {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(
    dialog
      .getByRole('paragraph')
      .elements()
      .map((p) => p.textContent),
  ).toEqual([
    'Choose a theme file exported from OpenStudio. Its fonts come with it.',
    '“Changed Herald” is already in this browser with different settings.',
    'Replace changes it for the 0 charts that use it the next time they apply it.',
    'A copy is added beside it.',
  ]);
  expect(
    dialog
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Close Import theme', 'Choose another file', 'Cancel', 'Replace', 'Import as a copy']);
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect
    .element(studio.getByRole('row', { name: 'Changed Herald Yours', exact: true }))
    .toBeVisible();
  const record = await (await openThemeStore()).themes.get('herald');
  expect(record?.meta).toEqual({
    id: 'herald',
    name: 'Changed Herald',
    revision: 2,
    updatedAt: expect.any(Number),
    status: 'ok',
    assetIds: [],
    editable: true,
  });
  expect(JSON.parse(record?.body ?? 'null')).toEqual(changed);
  expect(
    studio
      .getByRole('grid', { name: 'Theme', exact: true })
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual(['Clarity', 'Broadsheet', 'Wire', 'High contrast', 'Changed HeraldYours']);
});

test('same content is reported without writing', async () => {
  const studio = await openMissing([herald]);
  const { themes } = await openThemeStore();
  const before = await themes.get('herald');
  const dialog = await upload(studio, herald);
  await expect
    .element(dialog.getByText('“Herald” is already in this browser.', { exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeDisabled();
  expect(
    dialog
      .getByRole('paragraph')
      .elements()
      .map((p) => p.textContent),
  ).toEqual([
    'Choose a theme file exported from OpenStudio. Its fonts come with it.',
    '“Herald” is already in this browser.',
  ]);
  expect(
    dialog
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Close Import theme', 'Choose another file', 'Cancel', 'Import theme']);
  expect(dialog.getByRole('alert').elements()).toEqual([]);
  expect(await themes.get('herald')).toEqual(before);
  expect(await themes.list()).toEqual([before]);
});

test('built-in collision cannot replace the built-in', async () => {
  const studio = await openMissing([herald]);
  const dialog = await upload(studio, changed);
  await expect.element(dialog.getByRole('button', { name: 'Replace', exact: true })).toBeVisible();
  await expect
    .element(
      dialog.getByText(
        'Replace changes it for the 0 charts that use it the next time they apply it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await upload(studio, { ...BUILT_IN_THEMES[0], name: 'Different' });
  await expect
    .element(
      dialog.getByText('“Different” is already in this browser with different settings.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Import as a copy', exact: true }))
    .toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Replace', exact: true }))
    .not.toBeInTheDocument();
  expect(
    dialog
      .getByRole('paragraph')
      .elements()
      .map((p) => p.textContent),
  ).toEqual([
    'Choose a theme file exported from OpenStudio. Its fonts come with it.',
    '“Different” is already in this browser with different settings.',
    'A copy is added beside it.',
  ]);
  expect(
    dialog
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Close Import theme', 'Choose another file', 'Cancel', 'Import as a copy']);
});

test('copy preserves the original and adds a separately named theme', async () => {
  const studio = await openMissing([herald]);
  const { themes } = await openThemeStore();
  const before = await themes.get('herald');
  const dialog = await upload(studio, changed);
  await dialog.getByRole('button', { name: 'Import as a copy', exact: true }).click();
  await expect
    .element(studio.getByRole('row', { name: 'Copy of Changed Herald Yours', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('row', { name: 'Herald Yours', exact: true }))
    .toBeVisible();
  expect(await themes.get('herald')).toEqual(before);
  const copy = await themes.get('copy-of-changed-herald');
  expect(JSON.parse(copy?.body ?? 'null')).toEqual({
    ...changed,
    id: 'copy-of-changed-herald',
    name: 'Copy of Changed Herald',
  });
  expect(copy?.meta).toEqual({
    id: 'copy-of-changed-herald',
    name: 'Copy of Changed Herald',
    revision: 1,
    updatedAt: expect.any(Number),
    status: 'ok',
    assetIds: [],
    editable: true,
  });
  expect(await themes.list()).toEqual(expect.arrayContaining([before, copy]));
  expect((await themes.list()).map(({ meta }) => meta.id).sort()).toEqual([
    'copy-of-changed-herald',
    'herald',
  ]);
  expect(
    studio
      .getByRole('grid', { name: 'Theme', exact: true })
      .getByRole('row')
      .elements()
      .map((row) => row.textContent),
  ).toEqual([
    'Clarity',
    'Broadsheet',
    'Wire',
    'High contrast',
    'Copy of Changed HeraldYours',
    'HeraldYours',
  ]);
});

test('importing a changed file replaces the missing notice with an update', async () => {
  const studio = await openMissing();
  const changedMissing = {
    ...herald,
    id: 'missing',
    name: 'Missing',
    config: {
      ...herald.config,
      colors: { ...herald.config.colors, categorical: ['#123456', '#abcdef'] },
    },
  };
  const dialog = await upload(studio, changedMissing);
  await dialog.getByRole('button', { name: 'Import theme', exact: true }).click();
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect.element(section.getByText('Theme updated', { exact: true })).toBeVisible();
  await expect
    .element(
      section.getByText(
        '“Missing” was updated. Apply it to this chart, or keep its current look.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .not.toBeInTheDocument();
});

test('collision explains the number of charts affected by replacement', async () => {
  const missing = { ...herald, id: 'missing', name: 'Missing' };
  const chart = withTheme(newProject(revenueSpec), herald);
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), missing),
    charts: [chart, withTheme(newProject(revenueSpec), herald)],
    themes: { stored: [herald] },
  });
  await studio.getByRole('button', { name: 'Import theme', exact: true }).click();
  const dialog = await upload(studio, changed);
  await expect
    .element(
      dialog.getByText(
        'Replace changes it for the 2 charts that use it the next time they apply it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(dialog.getByText('A copy is added beside it.', { exact: true }))
    .toBeVisible();
});

test('a stale replacement refreshes the plan and can be retried', async () => {
  const studio = await openMissing([herald]);
  const dialog = await upload(studio, changed);
  await expect.element(dialog.getByRole('button', { name: 'Replace', exact: true })).toBeVisible();
  const { themes } = await openThemeStore();
  await saveTheme(themes, { ...herald, name: 'Other tab' }, 1);
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect
    .element(dialog.getByText('This theme was changed in another tab.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect
    .element(studio.getByRole('row', { name: 'Changed Herald Yours', exact: true }))
    .toBeVisible();
  expect((await themes.get('herald'))?.meta.revision).toBe(3);
});

test('a collision explains replacement for one chart', async () => {
  const missing = { ...herald, id: 'missing', name: 'Missing' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), missing),
    charts: [withTheme(newProject(revenueSpec), herald)],
    themes: { stored: [herald] },
  });
  await studio.getByRole('button', { name: 'Import theme', exact: true }).click();
  const dialog = await upload(studio, changed);
  await expect
    .element(
      dialog.getByText(
        'Replace changes it for the 1 chart that uses it the next time they apply it.',
        { exact: true },
      ),
    )
    .toBeVisible();
});
