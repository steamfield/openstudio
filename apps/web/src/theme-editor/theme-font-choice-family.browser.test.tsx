/** Exercises choosing and naming a theme font family: bundled fonts, uploads that shadow them, validation, saved stacks and loaded bytes. */

import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, onTestFinished, test, vi } from 'vitest';
import { select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { woff2Bytes } from '../test/fonts';
import { renderStudio } from '../test/studio';
import {
  chart,
  editor,
  expectNotices,
  expectStoredTheme,
  herald,
  holdThemeAssets,
  holdThemeTime,
  store,
} from '../test/theme-editor';
import { openTheme } from '../themes/theme-library';
import {
  BUNDLED_OPTIONS,
  chooseFont,
  faces,
  familyStack,
  invalidFamily,
  row,
  upload,
} from './theme-font-choice.test-support';

test('choosing a bundled font loads its face, draws the sheet in it and saves its stack', async () => {
  const studio = await editor();
  const stack = '"Libre Franklin", Arial, sans-serif';
  const title = studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .getByText(/^Amazon pulls away/);
  await expect
    .poll(async () => getComputedStyle(await title.findElement()).fontFamily, RENDERED_DOWNLOAD)
    .not.toBe(stack);
  await chooseFont(studio, 'Libre Franklin');
  await expect.element(select(studio, 'Font')).toHaveTextContent('Libre Franklin');
  await expect
    .poll(async () => getComputedStyle(await title.findElement()).fontFamily, RENDERED_DOWNLOAD)
    .toBe(stack);
  await expect
    .poll(() => faces('Libre Franklin').map(({ status }) => status), RENDERED_DOWNLOAD)
    .toEqual(['loaded']);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    await store(),
    { ...herald, config: { ...herald.config, fonts: { ...herald.config.fonts, family: stack } } },
    2,
  );
});

test('an upload named like a bundled font replaces it in the menus and saves, while Inter stays reserved', async () => {
  const { studio } = await upload();
  const family = row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true });
  await family.fill('Inter');
  await expect
    .element(row(studio).getByText(/^“Inter” is a font OpenStudio already includes\./))
    .toBeVisible();
  await family.fill('Roboto');
  await expect.element(row(studio).getByText(/already includes/)).not.toBeInTheDocument();
  await select(studio, 'Font').click();
  await expect
    .poll(() =>
      studio
        .getByRole('option')
        .elements()
        .map((option) => option.textContent),
    )
    .toEqual([...BUNDLED_OPTIONS.filter((option) => option !== 'RobotoSans'), 'Roboto']);
  await studio.getByRole('option', { name: 'Roboto', exact: true }).click();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  const opened = await openTheme(await store(), 'herald');
  if (opened.kind !== 'stored') throw new Error('Expected the saved Herald theme.');
  expect({
    family: opened.theme.config.fonts?.family,
    fonts: opened.theme.fonts.map(({ family, weight, style }) => ({ family, weight, style })),
  }).toEqual({
    family: '"Roboto", "Inter Variable", Inter, sans-serif',
    fonts: [{ family: 'Roboto', weight: '400', style: 'normal' }],
  });
});

test('a selected family stays selected through an invalid rename and saves the corrected stack', async () => {
  const { studio, assetId } = await upload();
  await chooseFont(studio);
  const family = row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true });
  await family.fill('');
  await expectNotices(studio, [invalidFamily, 'Unsaved changes']);
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await family.fill('Renamed Mono');
  await expect.element(select(studio, 'Font')).toHaveTextContent('Renamed Mono');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      fonts: [{ family: 'Renamed Mono', weight: '400', style: 'normal', assetId }],
      config: {
        ...herald.config,
        fonts: {
          ...herald.config.fonts,
          family: '"Renamed Mono", "Inter Variable", Inter, sans-serif',
        },
      },
    },
    2,
  );
});

test('font family validation refuses bundled and unsafe names with a valid near miss', async () => {
  const { studio } = await upload();
  const family = row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true });
  for (const [value, error] of [
    ['', invalidFamily],
    ['Herald;', invalidFamily],
    ['Inter', '“Inter” is a font OpenStudio already includes. Name the uploaded font differently.'],
  ]) {
    await family.fill(value);
    await expectNotices(studio, [error, 'Unsaved changes']);
    await expect
      .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
      .toBeDisabled();
  }
  await family.fill('Interstate Sans');
  await expectNotices(studio, ['Unsaved changes']);
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeEnabled();
});

test('opening a saved font theme draws only after the stored face is ready', async () => {
  holdThemeTime();
  const bytes = await woff2Bytes();
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const theme: StudioTheme = {
    ...herald,
    fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', assetId }],
    config: { ...herald.config, fonts: { ...herald.config.fonts, family: familyStack } },
  };
  const studio = await renderStudio({
    project: chart,
    themes: { stored: [theme], assets: [bytes] },
    hash: '#/',
  });
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  const release = await holdThemeAssets();
  location.hash = '#/themes/herald';
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  const sheet = await studio
    .getByRole('region', { name: 'Theme sheet', exact: true })
    .findElement();
  await expect
    .poll(async () =>
      (
        await studio
          .getByRole('region', { name: 'Theme sheet', exact: true })
          .getByRole('status', { name: 'Loading fonts', exact: true })
          .elements()
      ).map((element) => element.textContent),
    )
    .toEqual(['Loading fonts']);
  expect(Array.from(sheet.querySelectorAll('svg,table'))).toEqual([]);
  expect(faces()).toEqual([]);
  await release();
  await expect
    .poll(() => faces(), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  const title = studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .getByText(/^Amazon pulls away/);
  await expect
    .poll(async () => getComputedStyle(await title.findElement()).fontFamily, RENDERED_DOWNLOAD)
    .toBe(familyStack);
  await expectNotices(studio, []);
});

test('family edits reuse loaded font bytes if later asset reads fail', async () => {
  const { studio } = await upload();
  await expect
    .poll(() => faces(), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  const original = IDBObjectStore.prototype.get;
  const get = vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    if (this.name === 'themeAssets') throw new DOMException('Unavailable', 'InvalidStateError');
    return original.call(this, key);
  });
  onTestFinished(() => get.mockRestore());
  await row(studio)
    .getByRole('textbox', { name: 'Family for font 1', exact: true })
    .fill('Renamed Mono');
  await expect
    .poll(() => faces('Renamed Mono'), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Renamed Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  await expectNotices(studio, ['Unsaved changes']);
});

test('registration waits until rapid family edits settle on the final name', async () => {
  const { studio } = await upload();
  await expect
    .poll(() => faces(), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const family = row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true });
  await family.fill('Intermediate Mono');
  expect(faces('Intermediate Mono')).toEqual([]);
  await family.fill('Final Mono');
  expect(faces('Intermediate Mono')).toEqual([]);
  expect(faces('Final Mono')).toEqual([]);
  vi.runOnlyPendingTimers();
  await expect
    .poll(() => faces('Final Mono'), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Final Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  expect(faces('Intermediate Mono')).toEqual([]);
  await expectNotices(studio, ['Unsaved changes']);
});
