import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { expect, onTestFinished, test, vi } from 'vitest';
import { openThemeStore } from '../store/open-theme-store';
import { failThemeWrites } from '../test/storage';
import { renderStudio } from '../test/studio';
import { PNG_LOGO } from '../test/theme-brand';
import { themeFileInput } from '../test/theme-import';
import { saveTheme } from '../themes/theme-library';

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

async function upload(studio: Awaited<ReturnType<typeof renderStudio>>, value: unknown) {
  const dialog = studio.getByRole('dialog', { name: 'Import theme', exact: true });
  const label = dialog.getByRole('button', { name: 'Choose another file', exact: true }).elements()
    .length
    ? 'Choose another file'
    : 'Choose a file';
  const input = await themeFileInput(dialog, label);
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

test('an invalid file shows the parser refusal and allows choosing another', async () => {
  const studio = await openMissing();
  const dialog = await upload(studio, { format: 'wrong' });
  await expect
    .element(dialog.getByText('This file cannot be imported', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      dialog.getByText(`The theme's "format" field must be "openstudio-theme".`, { exact: true }),
    )
    .toBeVisible();
  expect(
    dialog
      .getByRole('alert')
      .elements()
      .map((notice) => notice.textContent),
  ).toEqual([`This file cannot be importedThe theme's "format" field must be "openstudio-theme".`]);
  await dialog.getByRole('button', { name: 'Choose another file', exact: true }).click();
  await upload(studio, herald);
  await expect.element(dialog.getByText('herald.theme.json', { exact: true })).toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeEnabled();
  await expect.element(dialog.getByRole('alert')).not.toBeInTheDocument();
});

test('a theme file with a JPEG logo is refused with the exact logo field error', async () => {
  const studio = await openMissing();
  const dialog = await upload(studio, {
    ...herald,
    config: {
      ...herald.config,
      logo: { src: 'data:image/jpeg;base64,/9j/', height: 24, alt: 'Herald' },
    },
  });
  await expect
    .element(dialog.getByText('This file cannot be imported', { exact: true }))
    .toBeVisible();
  expect(
    dialog
      .getByRole('alert')
      .elements()
      .map((notice) => notice.textContent),
  ).toEqual([
    'This file cannot be importedThe theme\'s "config.logo.src" field must be a PNG or SVG data URL up to 200 KB.',
  ]);
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeDisabled();
  expect(await (await openThemeStore()).themes.list()).toEqual([]);
});

test.each([
  {
    kind: 'zero height',
    fields: { height: 0 },
    message: 'The theme\'s "config.logo.height" field must be a positive number.',
  },
  {
    kind: 'unknown position',
    fields: { position: 'middle' },
    message:
      'The theme\'s "config.logo.position" field must be top-left, top-right, bottom-left or bottom-right.',
  },
])('a theme file with $kind shows the exact logo refusal', async ({ fields, message }) => {
  const studio = await openMissing();
  const dialog = await upload(studio, {
    ...herald,
    config: { ...herald.config, logo: { src: PNG_LOGO, height: 24, alt: 'Herald', ...fields } },
  });
  await expect.element(dialog.getByText(message, { exact: true })).toBeVisible();
  expect(
    dialog
      .getByRole('alert')
      .elements()
      .map((notice) => notice.textContent),
  ).toEqual([`This file cannot be imported${message}`]);
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeDisabled();
  expect(await (await openThemeStore()).themes.list()).toEqual([]);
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

test('storage full is shown in the import dialog', async () => {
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
        { exact: true },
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

test('theme storage failure is not blamed on the file', async () => {
  const studio = await openMissing([herald]);
  const original = IDBObjectStore.prototype.get;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (this.name === 'themeBodies') throw new DOMException('Unavailable', 'UnknownError');
    return original.call(this, key);
  });
  onTestFinished(() => failure.mockRestore());
  const dialog = await upload(studio, changed);
  await expect
    .element(dialog.getByText('Could not import the theme', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      dialog.getByText('Chart storage is not working. Reload the page and try again.', {
        exact: true,
      }),
    )
    .toBeVisible();
});

test('a chart-list failure leaves the collision import available', async () => {
  const studio = await openMissing([herald]);
  const original = IDBObjectStore.prototype.getAll;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'meta') throw new DOMException('Unavailable', 'UnknownError');
    return original.apply(this, args);
  });
  onTestFinished(() => failure.mockRestore());
  const dialog = await upload(studio, changed);
  await expect.element(dialog.getByRole('button', { name: 'Replace', exact: true })).toBeEnabled();
  expect(
    dialog
      .getByRole('paragraph')
      .elements()
      .map((p) => p.textContent),
  ).toEqual([
    'Choose a theme file exported from OpenStudio. Its fonts come with it.',
    '“Changed Herald” is already in this browser with different settings.',
    'A copy is added beside it.',
  ]);
});

test('a theme store failure during save is not blamed on the file', async () => {
  const studio = await openMissing();
  const dialog = await upload(studio, herald);
  await expect
    .element(dialog.getByRole('button', { name: 'Import theme', exact: true }))
    .toBeEnabled();
  const original = IDBObjectStore.prototype.put;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'themeBodies') throw new DOMException('Unavailable', 'UnknownError');
    return original.call(this, value, key);
  });
  onTestFinished(() => failure.mockRestore());
  await dialog.getByRole('button', { name: 'Import theme', exact: true }).click();
  await expect
    .element(dialog.getByText('Could not import the theme', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      dialog.getByText('Chart storage is not working. Reload the page and try again.', {
        exact: true,
      }),
    )
    .toBeVisible();
});
