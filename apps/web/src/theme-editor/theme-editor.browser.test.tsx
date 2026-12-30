import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, test } from 'vitest';
import { select } from '../test/data-step';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../test/document-menu';
import { woff2Bytes } from '../test/fonts';
import { renderStudio } from '../test/studio';
import {
  builtInRows,
  chart,
  expectNotices,
  expectStoredTheme,
  herald,
  holdThemeTime,
  sport,
  store,
  themeRows,
} from '../test/theme-editor';
import { openTheme, readThemeFile } from '../themes/theme-library';

test('lists built-ins and stored themes with their live chart usage', async () => {
  const studio = await renderStudio({
    project: chart,
    charts: [chart],
    themes: { stored: [herald, sport] },
    hash: '#/themes',
  });
  await expect
    .poll(async () =>
      (
        await studio.getByRole('grid', { name: 'Themes', exact: true }).getByRole('row').elements()
      ).map((row) => row.textContent),
    )
    .toEqual([...builtInRows, 'Herald2 charts', 'Herald SportNo charts']);
  await expectNotices(studio, []);
});
test('a built-in opens read-only with every editing control disabled', async () => {
  const studio = await renderStudio({ hash: '#/themes/broadsheet' });
  await expect
    .element(studio.getByText('Broadsheet is built in and opens read-only.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Brand No logo', exact: true }))
    .toBeVisible();
  const settings = studio.getByRole('complementary', { name: 'Theme settings', exact: true });
  await expect.element(studio.getByText('Read-only', { exact: true })).toBeVisible();
  await expect
    .poll(async () =>
      (await settings.getByRole('textbox').elements()).map((field) => ({
        name: field.getAttribute('aria-label'),
        disabled: field.hasAttribute('disabled'),
      })),
    )
    .toEqual([
      ...[
        'Name',
        'Title size',
        'Description size',
        'Notes and source size',
        'Axis labels size',
        'Height',
        'Logo description',
        'Source prefix',
        'Background',
        'Text',
        'Grid lines',
        'Muted',
        ...Array.from({ length: 6 }, (_, i) => `Color ${i + 1}`),
        ...Array.from({ length: 6 }, (_, i) => `Dark stop ${i + 1}`),
        'Space between header and chart',
        'Space between chart and footer',
      ].map((name) => ({ name, disabled: true })),
    ]);
  for (const name of [
    'Font',
    'Title font',
    'Title weight',
    'Description weight',
    'Notes and source weight',
    'Position',
    'Default ramp',
  ])
    await expect.element(select(settings, name)).toBeDisabled();
  for (const name of ['Header alignment', 'Footer alignment']) {
    const group = settings.getByRole('radiogroup', { name, exact: true });
    for (const option of ['Left', 'Center', 'Right'])
      await expect.element(group.getByRole('radio', { name: option, exact: true })).toBeDisabled();
  }
  const variant = settings.getByRole('radiogroup', {
    name: 'Sequential dark variant',
    exact: true,
  });
  for (const option of ['Made from these colors', 'Custom'])
    await expect.element(variant.getByRole('radio', { name: option, exact: true })).toBeDisabled();
  await expect.element(variant.getByRole('radio', { name: 'Custom', exact: true })).toBeChecked();
  for (let i = 1; i <= 6; i++) {
    await expect
      .element(settings.getByRole('button', { name: `Move color ${i}`, exact: true }))
      .toBeDisabled();
    await expect
      .element(settings.getByRole('button', { name: `Remove color ${i}`, exact: true }))
      .toBeDisabled();
  }
  for (const name of ['Add a color', 'Paste hex values'])
    await expect.element(settings.getByRole('button', { name, exact: true })).toBeDisabled();
  await expect
    .element(settings.getByText('Drop WOFF2 files here', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(settings.getByText('Drop a PNG or SVG logo here', { exact: true }))
    .not.toBeInTheDocument();
  for (const name of ['Choose logo', 'Remove logo'])
    await expect
      .element(settings.getByRole('button', { name, exact: true }))
      .not.toBeInTheDocument();
  await expect
    .element(settings.getByRole('switch', { name: 'Include OpenChart attribution', exact: true }))
    .toBeDisabled();
  await expect
    .element(settings.getByRole('checkbox', { name: 'Use for new charts', exact: true }))
    .toBeEnabled();
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .not.toBeInTheDocument();
  await expectNotices(studio, []);
});
test('Duplicate to edit opens a stored, editable copy of a built-in with its name focused', async () => {
  holdThemeTime();
  const studio = await renderStudio({ hash: '#/themes/broadsheet' });
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toBeDisabled();
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-broadsheet');
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Copy of Broadsheet');
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toBeEnabled();
  await expect.element(studio.getByRole('textbox', { name: 'Name', exact: true })).toHaveFocus();
  await expect
    .poll(() => themeRows(studio))
    .toEqual([...builtInRows, 'Copy of BroadsheetNo charts']);
  const { BUILT_IN_THEMES } = await import('@openstudio/core/theme/built-in');
  await expectStoredTheme(
    await store(),
    { ...BUILT_IN_THEMES[1], id: 'copy-of-broadsheet', name: 'Copy of Broadsheet' },
    1,
  );
  await expectNotices(studio, []);
});
test('typing into the copy right after Duplicate to edit keeps the typed text', async () => {
  const studio = await renderStudio({ hash: '#/themes/broadsheet' });
  const name = studio.getByRole('textbox', { name: 'Name', exact: true });
  await expect.element(name).toHaveValue('Broadsheet');
  // A reader who types the moment the copy takes focus: the browser inserts the text as typing,
  // before the copy's route has finished opening it.
  const typeOnFocus = (event: FocusEvent) => {
    if (event.target !== name.query()) return;
    document.removeEventListener('focusin', typeOnFocus);
    document.execCommand('insertText', false, ' 2');
  };
  document.addEventListener('focusin', typeOnFocus);
  await studio.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes/copy-of-broadsheet');
  // Saving after the copy's route has opened it must keep the typed name, in the store and the field.
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  const themes = await store();
  await expect
    .poll(async () => {
      const opened = await openTheme(themes, 'copy-of-broadsheet');
      return opened.kind === 'stored' ? [opened.theme.name, opened.meta.revision] : opened.kind;
    })
    .toEqual(['Copy of Broadsheet 2', 2]);
  await expect.element(name).toHaveValue('Copy of Broadsheet 2');
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
});
test('unknown theme opens the theme list and Clarity', async () => {
  const studio = await renderStudio({ hash: '#/themes/nope' });
  await expect
    .element(studio.getByText('This theme is not in this browser.', { exact: true }))
    .toBeVisible();
  await expectNotices(studio, ['This theme is not in this browser.Open themes']);
  await studio.getByRole('button', { name: 'Open themes', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/themes');
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Clarity');
  await expect.poll(() => themeRows(studio)).toEqual(builtInRows);
  await expectNotices(studio, []);
});
test('exports the complete theme through the theme menu', async () => {
  const files = captureProjectDownloadBytes();
  const bytes = await woff2Bytes();
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const theme: StudioTheme = {
    ...herald,
    fonts: [{ family: 'Herald Sans', weight: '400', style: 'normal', assetId }],
  };
  const studio = await renderStudio({
    themes: { stored: [theme], assets: [bytes] },
    hash: '#/themes/herald',
  });
  const hint = studio.getByText('Drawn with your unsaved changes', { exact: true });
  const menu = studio.getByRole('button', { name: 'Herald, theme menu', exact: true });
  await expect.element(menu).toBeVisible();
  await expect.element(hint).not.toBeInTheDocument();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Unsaved export name');
  await expect.element(hint).toBeVisible();
  await studio
    .getByRole('button', { name: 'Unsaved export name, theme menu', exact: true })
    .click();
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
        theme: {
          ...theme,
          name: 'Unsaved export name',
          fonts: [{ ...theme.fonts[0], data: encodeFontData(bytes) }],
        },
      },
    ]);
});

test('an unreadable stored theme offers deletion rather than editing', async () => {
  const studio = await renderStudio({
    hash: '#/themes/damaged',
    themes: {
      raw: [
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
    },
  });
  await expect
    .element(studio.getByText('This theme cannot be read.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Delete theme', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .not.toBeInTheDocument();
  await expectNotices(studio, ['This theme cannot be read.Delete theme']);
  await expect.poll(() => themeRows(studio)).toEqual([...builtInRows, 'Damaged themeDamaged']);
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
  await expectNotices(studio, ['This browser is not keeping themes. Export themes to save them.']);
  await expect.poll(() => themeRows(studio)).toEqual(builtInRows);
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
    .toEqual(builtInRows);
  await expectNotices(studio, ['Themes could not be loaded. Reload the page to try again.']);
});

test('the shared brand opens the chart library from the theme screen', async () => {
  const studio = await renderStudio({ hash: '#/themes' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Clarity');
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect.poll(() => location.hash).toBe('#/');
});

test('newer theme storage displays its specific fallback reason', async () => {
  const { vi, onTestFinished } = await import('vitest');
  const original = IDBFactory.prototype.open;
  const open = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (
    this: IDBFactory,
    name,
    version,
  ) {
    if (name === 'openstudio-themes')
      throw new DOMException('Newer theme database', 'VersionError');
    return original.call(this, name, version);
  });
  onTestFinished(() => open.mockRestore());
  const studio = await renderStudio({ hash: '#/themes' });
  await expectNotices(studio, [
    'This browser holds themes from a newer version of OpenStudio. Reload to use them.',
  ]);
  await expect.poll(() => themeRows(studio)).toEqual(builtInRows);
});

test('the theme name has room for a visible menu cue beside the text', async () => {
  const studio = await renderStudio({ themes: { stored: [herald] }, hash: '#/themes/herald' });
  const trigger = studio.getByRole('button', { name: 'Herald, theme menu', exact: true });
  const button = await trigger.findElement();
  const style = getComputedStyle(button);
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = style.font;
  const content =
    button.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  expect(content - measure.measureText('Herald').width).toBeGreaterThanOrEqual(
    parseFloat(style.fontSize),
  );
  await trigger.click();
  await expect.element(studio.getByRole('menuitem', { name: 'Export theme' })).toBeVisible();
});
