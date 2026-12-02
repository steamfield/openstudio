import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, onTestFinished, test, vi } from 'vitest';
import { select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { ttfBytes, woff2Bytes } from '../test/fonts';
import { renderStudio } from '../test/studio';
import {
  chart,
  drop,
  editor,
  expectLeaveDialog,
  expectNotices,
  expectStoredTheme,
  herald,
  holdFileReads,
  holdThemeAssets,
  holdThemeTime,
  store,
} from '../test/theme-editor';
import { exportThemeFile, openTheme } from '../themes/theme-library';

const invalidFamily =
  'Use 1 to 64 letters, numbers, spaces, underscores or hyphens, without leading or trailing spaces.';
const familyStack = '"Herald Mono", "Inter Variable", Inter, sans-serif';
/** Every bundled font option's text: its name, then its kind. */
const BUNDLED_OPTIONS = [
  'InterSans',
  'RobotoSans',
  'Open SansSans',
  'Source Sans 3Sans',
  'Libre FranklinSans',
  'IBM Plex SansSans',
  'MontserratSans',
  'Roboto CondensedCondensed',
  'Source Serif 4Serif',
  'MerriweatherSerif',
  'LoraSerif',
  'Playfair DisplaySerif',
];
function row(studio: Awaited<ReturnType<typeof editor>>, index = 1) {
  return studio.getByRole('group', { name: `Uploaded font ${index}`, exact: true });
}
function faces(family = 'Herald Mono') {
  return Array.from(document.fonts)
    .filter((face) => face.family === family)
    .map((face) => ({
      family: face.family,
      weight: face.weight,
      style: face.style,
      status: face.status,
    }));
}
async function upload() {
  const studio = await editor();
  const bytes = await woff2Bytes();
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'HeraldMono-Regular.woff2')]);
  await expect
    .element(row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true }))
    .toHaveValue('Herald Mono');
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return { studio, bytes, assetId };
}
async function chooseFont(studio: Awaited<ReturnType<typeof editor>>, name = 'Herald Mono') {
  await select(studio, 'Font').click();
  await studio.getByRole('option', { name, exact: true }).click();
}

test('font refusals leave the draft and uploaded rows unchanged', async () => {
  const studio = await editor();
  const invalid = new File([new Uint8Array(ttfBytes())], 'HeraldSans-Bold.otf');
  await drop(studio, [invalid]);
  await expectNotices(studio, [
    'HeraldSans-Bold.otf: Tick “I may embed this font in published charts” to upload fonts.',
  ]);
  await expect.element(studio.getByText('Uploaded fonts, 0 of 4', { exact: true })).toBeVisible();
  expect(await studio.getByRole('group', { name: /^Uploaded font / }).elements()).toEqual([]);
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [invalid]);
  await expectNotices(studio, [
    'HeraldSans-Bold.otf: This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.',
  ]);
  await expect.element(studio.getByText('Uploaded fonts, 0 of 4', { exact: true })).toBeVisible();
  expect(await studio.getByRole('group', { name: /^Uploaded font / }).elements()).toEqual([]);
  await expectStoredTheme(await store(), herald, 1);
});

test('upload registers the face and choosing it draws the sheet in that font', async () => {
  const { studio } = await upload();
  await expect.element(row(studio).getByText('15 KB', { exact: true })).toBeVisible();
  await expect
    .poll(() => faces(), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  await chooseFont(studio);
  const title = studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .getByText(/^Amazon pulls away/);
  await expect
    .poll(async () => getComputedStyle(await title.findElement()).fontFamily, RENDERED_DOWNLOAD)
    .toBe(familyStack);
  await expectNotices(studio, ['Unsaved changes']);
});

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

test('saving an uploaded face persists its entire body', async () => {
  const { studio, assetId, bytes } = await upload();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    await store(),
    { ...herald, fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', assetId }] },
    2,
  );
  const themes = await store();
  const file = await exportThemeFile(themes, {
    ...herald,
    fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', assetId }],
  });
  expect(JSON.parse(new TextDecoder().decode(file.bytes))).toEqual({
    ...herald,
    fonts: [
      {
        family: 'Herald Mono',
        weight: '400',
        style: 'normal',
        assetId,
        data: encodeFontData(bytes),
      },
    ],
  });
  expect(new Uint8Array(await (await themes.getAsset(assetId))!.arrayBuffer())).toEqual(bytes);
});

test('a fifth font is refused while every existing face remains', async () => {
  const { studio, bytes } = await upload();
  await drop(
    studio,
    ['Two', 'Three', 'Four'].map(
      (name) => new File([new Uint8Array(bytes)], `${name}-Regular.woff2`),
    ),
  );
  await expect.element(studio.getByText('Uploaded fonts, 4 of 4', { exact: true })).toBeVisible();
  await drop(studio, [new File([new Uint8Array(bytes)], 'Five-Regular.woff2')]);
  await expectNotices(studio, [
    'Unsaved changes',
    'Five-Regular.woff2: A theme can hold up to four font files. Remove a font before uploading another.',
  ]);
  await expect
    .poll(async () =>
      Promise.all(
        (await studio.getByRole('textbox', { name: /^Family for font / }).elements()).map((input) =>
          input.getAttribute('value'),
        ),
      ),
    )
    .toEqual(['Herald Mono', 'Two', 'Three', 'Four']);
});

test('Remove releases the selected face and saves the Inter option as the fallback', async () => {
  const { studio } = await upload();
  await chooseFont(studio);
  await expect
    .poll(() => faces(), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  await row(studio).getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(() => faces(), RENDERED_DOWNLOAD).toEqual([]);
  await expect.element(select(studio, 'Font')).toHaveTextContent('Inter');
  await expect.element(studio.getByText('Uploaded fonts, 0 of 4', { exact: true })).toBeVisible();
  expect(await studio.getByRole('group', { name: /^Uploaded font / }).elements()).toEqual([]);
  // Keep a real edit after removal so the fallback is persisted even when the original was Inter.
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('After removal');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      name: 'After removal',
      config: {
        ...herald.config,
        fonts: { ...herald.config.fonts, family: BUILT_IN_THEMES[0].config.fonts?.family },
      },
    },
    2,
  );
});

test('leaving an unsaved theme releases its registered faces', async () => {
  const { studio } = await upload();
  await expect
    .poll(() => faces(), RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(studio.back);
  await expect.poll(() => faces(), RENDERED_DOWNLOAD).toEqual([]);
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

test('invalid guessed families upload into editable rows with inline reasons', async () => {
  const { studio, bytes } = await upload();
  await row(studio).getByRole('button', { name: 'Remove', exact: true }).click();
  await drop(studio, [
    new File([new Uint8Array(bytes)], 'Regular.woff2'),
    new File([new Uint8Array(bytes)], '東京-Regular.woff2'),
  ]);
  await expect
    .element(row(studio, 1).getByRole('textbox', { name: 'Family for font 1', exact: true }))
    .toHaveValue('');
  await expect
    .element(row(studio, 2).getByRole('textbox', { name: 'Family for font 2', exact: true }))
    .toHaveValue('東京');
  await expectNotices(studio, [invalidFamily, invalidFamily, 'Unsaved changes']);
  await row(studio, 1)
    .getByRole('textbox', { name: 'Family for font 1', exact: true })
    .fill('First');
  await row(studio, 2)
    .getByRole('textbox', { name: 'Family for font 2', exact: true })
    .fill('Second');
  await expectNotices(studio, ['Unsaved changes']);
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeEnabled();
});

test('filename face guessing respects word boundaries and Extra or Ultra Light', async () => {
  const studio = await editor();
  const bytes = await woff2Bytes();
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(
    studio,
    [
      'Lightfoot-Regular',
      'HeraldSans-ExtraLight',
      'HeraldSans-UltraLight',
      'HeraldSans-SemiBoldItalic',
    ].map((name) => new File([new Uint8Array(bytes)], `${name}.woff2`)),
  );
  for (const [index, family, weight, style] of [
    [1, 'Lightfoot', '400', 'Normal'],
    [2, 'Herald Sans', '200', 'Normal'],
    [3, 'Herald Sans', '200', 'Normal'],
    [4, 'Herald Sans', '600', 'Italic'],
  ]) {
    const number = Number(index);
    await expect
      .element(
        row(studio, number).getByRole('textbox', {
          name: `Family for font ${number}`,
          exact: true,
        }),
      )
      .toHaveValue(String(family));
    await expect
      .element(select(row(studio, number), `Weight for font ${number}`))
      .toHaveTextContent(String(weight));
    await expect
      .element(select(row(studio, number), `Style for font ${number}`))
      .toHaveTextContent(String(style));
  }
  await expectNotices(studio, ['Unsaved changes']);
});

test('a multi-file drop reports every refusal and continues with the valid files', async () => {
  const studio = await editor();
  const bytes = await woff2Bytes();
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [
    new File([new Uint8Array(ttfBytes())], 'Bad.otf'),
    new File([new Uint8Array(bytes)], 'Good-Regular.woff2'),
    new File(['bad'], 'Broken.woff2'),
  ]);
  await expectNotices(studio, [
    'Bad.otf: This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.',
    'Broken.woff2: This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.',
    'Unsaved changes',
  ]);
  await expect.element(studio.getByText('Uploaded fonts, 1 of 4', { exact: true })).toBeVisible();
  await expect
    .element(row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true }))
    .toHaveValue('Good');
  expect(
    (await studio.getByRole('group', { name: /^Uploaded font / }).elements()).map((group) =>
      group.getAttribute('aria-label'),
    ),
  ).toEqual(['Uploaded font 1']);
});

test('Save and Discard wait for a held upload before the complete face can be saved', async () => {
  const studio = await editor();
  const bytes = await woff2Bytes();
  const release = holdFileReads('Held-Regular.woff2');
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('With upload');
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'Held-Regular.woff2')]);
  await expect.element(studio.getByText('Uploading fonts', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Discard changes', exact: true }))
    .toBeDisabled();
  await release();
  await expect
    .element(row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true }))
    .toHaveValue('Held');
  await expect
    .element(studio.getByText('Uploading fonts', { exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      name: 'With upload',
      fonts: [{ family: 'Held', weight: '400', style: 'normal', assetId }],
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
          .getByText('Loading fonts', { exact: true })
          .elements()
      ).map((element) => element.textContent),
    )
    .toEqual(['Loading fonts', 'Loading fonts', 'Loading fonts', 'Loading fonts']);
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

test('leaving during an upload guards and cancels it while a later upload still saves', async () => {
  const studio = await editor();
  const bytes = await woff2Bytes();
  const release = holdFileReads('Cancelled-Regular.woff2');
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'Cancelled-Regular.woff2')]);
  await expect.element(studio.getByText('Uploading fonts', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  const dialog = await expectLeaveDialog(studio, 'Herald');
  await dialog.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect.poll(() => location.hash).toBe(studio.back);
  await release();
  await expect.poll(() => faces('Cancelled'), RENDERED_DOWNLOAD).toEqual([]);
  location.hash = `#/themes/herald?back=${encodeURIComponent(studio.back)}`;
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  await expect.element(studio.getByText('Uploaded fonts, 0 of 4', { exact: true })).toBeVisible();
  await expectNotices(studio, []);
  await expectStoredTheme(await store(), herald, 1);
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'AfterCancel-Regular.woff2')]);
  await expect
    .element(row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true }))
    .toHaveValue('After Cancel');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  await expectStoredTheme(
    await store(),
    { ...herald, fonts: [{ family: 'After Cancel', weight: '400', style: 'normal', assetId }] },
    2,
  );
});

test('reopening an uploaded face keeps its family label and stored size', async () => {
  const { studio } = await upload();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await studio.getByRole('row', { name: 'Broadsheet Built in', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Broadsheet');
  await studio.getByRole('row', { name: 'Herald 1 chart', exact: true }).click();
  await expect.element(row(studio).getByText('Herald Mono', { exact: true })).toBeVisible();
  await expect.element(row(studio).getByText('15 KB', { exact: true })).toBeVisible();
  await expectNotices(studio, []);
});

test.each([
  'Remove',
  'Discard changes',
])('an uploaded font stays out of storage after %s', async (action) => {
  const { studio, assetId } = await upload();
  await studio.getByRole('button', { name: action, exact: true }).click();
  await expect.element(studio.getByText('Uploaded fonts, 0 of 4', { exact: true })).toBeVisible();
  expect(await (await store()).getAsset(assetId)).toBeNull();
  await expectStoredTheme(await store(), herald, 1);
});

test('invalid uploaded family names never become selectable font options', async () => {
  const { studio } = await upload();
  await row(studio).getByRole('textbox', { name: 'Family for font 1', exact: true }).fill('');
  for (const label of ['Font', 'Title font']) {
    await select(studio, label).click();
    expect(
      studio
        .getByRole('option')
        .elements()
        .map((option) => option.textContent),
    ).toEqual(label === 'Font' ? BUNDLED_OPTIONS : ['Same as body', ...BUNDLED_OPTIONS]);
    await studio.userEvent.keyboard('{Escape}');
  }
});
