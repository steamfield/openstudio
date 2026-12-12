/** Exercises what the import dialog refuses and how it words failures: invalid files, logo errors, full storage and store failures. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { openThemeStore } from '../store/open-theme-store';
import { failThemeWrites } from '../test/storage';
import { PNG_LOGO } from '../test/theme-brand';
import { changed, herald, openMissing, upload } from './ImportThemeDialog.test-support';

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
