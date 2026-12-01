import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { encodeFontData } from '@openstudio/core/theme/files';
import { expect, test } from 'vitest';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../test/document-menu';
import { woff2Bytes } from '../test/fonts';
import { renderStudio } from '../test/studio';
import { readThemeFile } from '../themes/theme-library';
import { chart, herald, sport } from './test-support';

test('lists built-ins and stored themes with their live chart usage', async () => {
  const studio = await renderStudio({
    project: chart,
    charts: [withTheme(newProject(revenueSpec), herald)],
    themes: { stored: [herald, sport] },
    hash: '#/themes',
  });
  await expect
    .poll(async () =>
      (
        await studio.getByRole('grid', { name: 'Themes', exact: true }).getByRole('row').elements()
      ).map((row) => row.textContent),
    )
    .toEqual([
      'ClarityBuilt in',
      'BroadsheetBuilt in',
      'WireBuilt in',
      'High contrastBuilt in',
      'Herald2 charts',
      'Herald SportNo charts',
    ]);
});
test('built-ins disable editing and duplicate immediately into an editable copy', async () => {
  const studio = await renderStudio({ hash: '#/themes/broadsheet' });
  await expect
    .element(studio.getByText('Broadsheet is built in and opens read-only.', { exact: true }))
    .toBeVisible();
  for (const name of ['Name', 'Color 1', 'Title size'])
    await expect.element(studio.getByRole('textbox', { name, exact: true })).toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-broadsheet');
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Copy of Broadsheet');
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toBeEnabled();
  await expect
    .element(studio.getByRole('row', { name: 'Copy of Broadsheet No charts', exact: true }))
    .toBeVisible();
});
test('unknown theme opens the theme list and Clarity', async () => {
  const studio = await renderStudio({ hash: '#/themes/nope' });
  await expect
    .element(studio.getByText('This theme is not in this browser.', { exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Open themes', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes');
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Clarity');
});
test('exports the complete theme through the theme menu', async () => {
  const files = captureProjectDownloadBytes();
  const bytes = await woff2Bytes();
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const theme = {
    ...herald,
    fonts: [{ family: 'Herald Sans', weight: '400', style: 'normal' as const, assetId }],
  };
  const studio = await renderStudio({
    themes: { stored: [theme], assets: [bytes] },
    hash: '#/themes/herald',
  });
  await studio.getByRole('button', { name: 'Herald, theme menu', exact: true }).click();
  await studio.getByRole('menuitem', { name: 'Export theme', exact: true }).click();
  await expect
    .poll(
      async () =>
        Promise.all(
          files.map(async (file) => ({
            name: file.name,
            theme: await readThemeFile(await file.bytes),
          })),
        ),
      RENDERED_DOWNLOAD,
    )
    .toEqual([
      {
        name: 'herald.theme.json',
        theme: { ...theme, fonts: [{ ...theme.fonts[0], data: encodeFontData(bytes) }] },
      },
    ]);
});

test('an unreadable stored theme offers deletion rather than editing', async () => {
  const { seedRawThemes } = await import('../test/storage');
  const studio = await renderStudio({ hash: '#/themes' });
  await seedRawThemes(
    [
      {
        meta: {
          id: 'damaged',
          name: 'Damaged theme',
          revision: 1,
          updatedAt: 1,
          status: 'damaged',
          assetIds: [],
          editable: true,
        },
        body: '{broken',
      },
    ],
    indexedDB,
  );
  location.hash = '#/themes/damaged';
  await expect
    .element(studio.getByText('This theme cannot be read.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Delete theme', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .not.toBeInTheDocument();
});

test('memory fallback explains that themes must be exported', async () => {
  const { vi, onTestFinished } = await import('vitest');
  const open = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(() => {
    throw new DOMException('Unavailable', 'SecurityError');
  });
  onTestFinished(() => open.mockRestore());
  const studio = await renderStudio({ hash: '#/themes' });
  await expect
    .element(
      studio.getByText('This browser is not keeping themes. Export themes to save them.', {
        exact: true,
      }),
    )
    .toBeVisible();
});

test('failed theme listing keeps every built-in and explains the failure', async () => {
  const { vi, onTestFinished } = await import('vitest');
  const original = IDBObjectStore.prototype.getAll;
  const getAll = vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'themes') throw new DOMException('Unavailable', 'UnknownError');
    return original.apply(this, args);
  });
  onTestFinished(() => getAll.mockRestore());
  const studio = await renderStudio({ hash: '#/themes' });
  await expect
    .element(
      studio.getByText('Themes could not be loaded. Reload the page to try again.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .poll(async () =>
      (
        await studio.getByRole('grid', { name: 'Themes', exact: true }).getByRole('row').elements()
      ).map((row) => row.textContent),
    )
    .toEqual(['ClarityBuilt in', 'BroadsheetBuilt in', 'WireBuilt in', 'High contrastBuilt in']);
});
