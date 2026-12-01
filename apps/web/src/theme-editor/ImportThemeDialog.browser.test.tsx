import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { expect, test, vi } from 'vitest';
import { renderStudio } from '../test/studio';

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
  await expect
    .element(
      studio.getByText('Choose a theme file exported from OpenStudio. Its fonts come with it.'),
    )
    .toBeVisible();
  const dialog = await upload(studio, herald);
  await dialog.getByRole('button', { name: 'Import theme', exact: true }).click();
  await expect.element(studio.getByRole('row', { name: 'Herald In use · Yours' })).toBeVisible();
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

async function upload(studio: Awaited<ReturnType<typeof renderStudio>>, value: unknown) {
  const dialog = studio.getByRole('dialog', { name: 'Import theme' });
  const input = (await dialog.findElement()).querySelector('input[type=file]');
  if (!input) throw new Error('Missing file input');
  await studio.userEvent.upload(
    input,
    new File([JSON.stringify(value)], 'herald.theme.json', { type: 'application/json' }),
  );
  return dialog;
}

const herald = { ...BUILT_IN_THEMES[0], id: 'herald', name: 'Herald' };
const changed = { ...herald, name: 'Changed Herald' };

async function openMissing(stored: (typeof herald)[] = []) {
  const missing = { ...herald, id: 'missing', name: 'Missing' };
  const studio = await renderStudio({
    hash: '#/visualize/layout',
    project: withTheme(newProject(revenueSpec), missing),
    themes: { stored },
  });
  const section = studio.getByRole('group', { name: 'Theme', exact: true });
  await expect
    .element(section.getByText('Theme not in this browser', { exact: true }))
    .toBeVisible();
  await section.getByRole('button', { name: 'Import theme', exact: true }).click();
  return studio;
}

test('collision offers replacement and copying, and replace updates the stored theme', async () => {
  const studio = await openMissing([herald]);
  const dialog = await upload(studio, changed);
  await expect
    .element(
      dialog.getByText('“Changed Herald” is already in this browser with different settings.'),
    )
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect.element(studio.getByRole('row', { name: 'Changed Herald Yours' })).toBeVisible();
  const { openThemeStore } = await import('../store/open-theme-store');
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
  const { openThemeStore } = await import('../store/open-theme-store');
  const { themes } = await openThemeStore();
  const before = await themes.get('herald');
  const dialog = await upload(studio, herald);
  await expect.element(dialog.getByText('“Herald” is already in this browser.')).toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeDisabled();
  expect(await themes.get('herald')).toEqual(before);
  expect(await themes.list()).toEqual([before]);
});

test('built-in collision cannot replace the built-in', async () => {
  const studio = await openMissing([herald]);
  const dialog = await upload(studio, changed);
  await expect.element(dialog.getByRole('button', { name: 'Replace', exact: true })).toBeVisible();
  await upload(studio, { ...BUILT_IN_THEMES[0], name: 'Different' });
  await expect
    .element(
      dialog.getByText('“Different” is already in this browser with different settings.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(dialog.getByRole('button', { name: 'Import as a copy' })).toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Replace', exact: true }))
    .not.toBeInTheDocument();
});

test('an invalid file shows the parser refusal and allows choosing another', async () => {
  const studio = await openMissing();
  const dialog = await upload(studio, { format: 'wrong' });
  await expect.element(dialog.getByText('This file cannot be imported')).toBeVisible();
  await expect
    .element(dialog.getByText(`The theme's "format" field must be "openstudio-theme".`))
    .toBeVisible();
  expect(
    dialog
      .getByRole('alert')
      .elements()
      .map((notice) => notice.textContent),
  ).toEqual([`This file cannot be importedThe theme's "format" field must be "openstudio-theme".`]);
  const input = (await dialog.findElement()).querySelector('input[type=file]');
  if (!input) throw new Error('Missing replacement file input');
  const activate = vi.fn((event: Event) => event.preventDefault());
  input.addEventListener('click', activate, { once: true });
  await dialog.getByRole('button', { name: 'Choose another file' }).click();
  expect(activate).toHaveBeenCalledOnce();
});

test('copy preserves the original and adds a separately named theme', async () => {
  const studio = await openMissing([herald]);
  const { openThemeStore } = await import('../store/open-theme-store');
  const { themes } = await openThemeStore();
  const before = await themes.get('herald');
  const dialog = await upload(studio, changed);
  await dialog.getByRole('button', { name: 'Import as a copy' }).click();
  await expect
    .element(studio.getByRole('row', { name: 'Copy of Changed Herald Yours' }))
    .toBeVisible();
  await expect.element(studio.getByRole('row', { name: 'Herald Yours' })).toBeVisible();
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

test('storage full is shown in the import dialog', async () => {
  const { failThemeWrites } = await import('../test/storage');
  const studio = await openMissing();
  const dialog = await upload(studio, herald);
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeEnabled();
  failThemeWrites();
  await dialog.getByRole('button', { name: 'Import theme', exact: true }).click();
  await expect
    .element(
      dialog.getByText(
        'The theme was not saved. This browser is out of space; delete charts or themes.',
      ),
    )
    .toBeVisible();
  expect(
    dialog
      .getByRole('alert')
      .elements()
      .map((notice) => notice.textContent),
  ).toEqual([
    'The theme could not be importedThe theme was not saved. This browser is out of space; delete charts or themes.',
  ]);
  const { openThemeStore } = await import('../store/open-theme-store');
  expect(await (await openThemeStore()).themes.list()).toEqual([]);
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
  await studio.getByRole('button', { name: 'Import theme' }).click();
  const dialog = await upload(studio, changed);
  await expect
    .element(
      dialog.getByText(
        'Replace changes it for the 2 charts that use it the next time they apply it.',
      ),
    )
    .toBeVisible();
  await expect.element(dialog.getByText('A copy is added beside it.')).toBeVisible();
});
