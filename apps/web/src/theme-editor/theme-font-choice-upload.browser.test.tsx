/** Exercises uploading theme fonts: refusals, face guessing, multi-file drops, held uploads, Remove and what is stored. */

import { BUILT_IN_THEMES } from '@openstudio/core/theme/built-in';
import { encodeFontData } from '@openstudio/core/theme/files';
import { expect, test } from 'vitest';
import { select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { ttfBytes, woff2Bytes } from '../test/fonts';
import {
  drop,
  editor,
  expectLeaveDialog,
  expectNotices,
  expectStoredTheme,
  herald,
  holdFileReads,
  store,
} from '../test/theme-editor';
import { exportThemeFile } from '../themes/theme-library';
import {
  BUNDLED_OPTIONS,
  chooseFont,
  faces,
  familyStack,
  invalidFamily,
  row,
  upload,
} from './theme-font-choice.test-support';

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
