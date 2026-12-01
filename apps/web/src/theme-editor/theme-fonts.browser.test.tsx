import { expect, test } from 'vitest';
import { select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { ttfBytes, woff2Bytes } from '../test/fonts';
import {
  drop,
  editor,
  expectNotices,
  expectStoredTheme,
  herald,
  store,
} from '../test/theme-editor';

test('font uploads require attestation and refuse a disguised TTF', async () => {
  const studio = await editor();
  const invalid = new File([new Uint8Array(ttfBytes())], 'HeraldSans-Bold.otf');
  await drop(studio, [invalid]);
  await expectNotices(studio, [
    'Tick “I may embed this font in published charts” to upload fonts.',
  ]);
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [invalid]);
  await expectNotices(studio, [
    'HeraldSans-Bold.otf: This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.',
  ]);
});
test('WOFF2 loads in the sheet, persists the face and refuses a fifth file', async () => {
  const studio = await editor();
  const bytes = await woff2Bytes();
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'IBMPlexMono-Regular.woff2')]);
  const fileRow = studio.getByRole('group', { name: 'IBMPlexMono-Regular.woff2', exact: true });
  await expect
    .element(fileRow.getByText('IBMPlexMono-Regular.woff2', { exact: true }))
    .toBeVisible();
  await expect.element(fileRow.getByText('15 KB', { exact: true })).toBeVisible();
  await expect.element(fileRow.getByRole('button', { name: 'Remove', exact: true })).toBeVisible();
  await expect
    .element(
      fileRow.getByRole('textbox', { name: 'Family for IBMPlexMono-Regular.woff2', exact: true }),
    )
    .toHaveValue('IBM Plex Mono');
  await expect
    .poll(
      () =>
        Array.from(document.fonts)
          .filter((face) => face.family === 'Herald Mono')
          .map((face) => ({
            family: face.family,
            weight: face.weight,
            style: face.style,
            status: face.status,
          })),
      RENDERED_DOWNLOAD,
    )
    .toEqual([]);
  await fileRow
    .getByRole('textbox', { name: 'Family for IBMPlexMono-Regular.woff2', exact: true })
    .fill('Herald Mono');
  await expect
    .poll(
      () =>
        Array.from(document.fonts)
          .filter((face) => face.family === 'Herald Mono')
          .map((face) => ({
            family: face.family,
            weight: face.weight,
            style: face.style,
            status: face.status,
          })),
      RENDERED_DOWNLOAD,
    )
    .toEqual([{ family: 'Herald Mono', weight: '400', style: 'normal', status: 'loaded' }]);
  await select(studio, 'Font').click();
  await studio.getByRole('option', { name: 'Herald Mono', exact: true }).click();
  const title = studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .getByText(/^Amazon pulls away/);
  await expect
    .poll(async () => getComputedStyle(await title.findElement()).fontFamily, RENDERED_DOWNLOAD)
    .toBe('"Herald Mono", "Inter Variable", Inter, sans-serif');
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  await expectStoredTheme(
    await store(),
    {
      ...herald,
      fonts: [{ family: 'Herald Mono', weight: '400', style: 'normal', assetId }],
      config: {
        ...herald.config,
        fonts: {
          ...herald.config.fonts,
          family: '"Herald Mono", "Inter Variable", Inter, sans-serif',
        },
      },
    },
    2,
  );
  await drop(
    studio,
    ['Two', 'Three', 'Four'].map(
      (name) => new File([new Uint8Array(bytes)], `${name}-Regular.woff2`),
    ),
  );
  await expect.element(studio.getByText('Uploaded fonts, 4 of 4', { exact: true })).toBeVisible();
  await expect
    .poll(async () =>
      (await studio.getByRole('group', { name: /\.woff2$/ }).elements()).map((row) =>
        row.getAttribute('aria-label'),
      ),
    )
    .toEqual([
      'IBMPlexMono-Regular.woff2',
      'Two-Regular.woff2',
      'Three-Regular.woff2',
      'Four-Regular.woff2',
    ]);
  await drop(studio, [new File([new Uint8Array(bytes)], 'Five-Regular.woff2')]);
  await expectNotices(studio, [
    'Unsaved changes',
    'A theme can hold up to four font files. Remove a font before uploading another.',
  ]);
  await fileRow.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect
    .poll(
      () =>
        Array.from(document.fonts)
          .filter((face) => face.family === 'Herald Mono')
          .map((face) => face.status),
      RENDERED_DOWNLOAD,
    )
    .toEqual([]);
  await expect.element(fileRow).not.toBeInTheDocument();
  await expect
    .poll(
      () =>
        Array.from(document.fonts)
          .filter((face) => ['Two', 'Three', 'Four'].includes(face.family))
          .map((face) => ({ family: face.family, status: face.status }))
          .sort((a, b) => a.family.localeCompare(b.family)),
      RENDERED_DOWNLOAD,
    )
    .toEqual([
      { family: 'Four', status: 'loaded' },
      { family: 'Three', status: 'loaded' },
      { family: 'Two', status: 'loaded' },
    ]);
  await studio.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await studio
    .getByRole('dialog', { name: 'Discard changes to “Herald”?', exact: true })
    .getByRole('button', { name: 'Discard changes', exact: true })
    .click();
  await expect.poll(() => location.hash).toBe(studio.back);
  await expect
    .poll(
      () =>
        Array.from(document.fonts)
          .filter((face) => ['Herald Mono', 'Two', 'Three', 'Four'].includes(face.family))
          .map((face) => face.family),
      RENDERED_DOWNLOAD,
    )
    .toEqual([]);
});

test('font family validation refuses bundled and unsafe names and filename words prefill the face', async () => {
  const studio = await editor();
  const bytes = await woff2Bytes();
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'Inter-Regular.woff2')]);
  await expectNotices(studio, [
    '“Inter” is a font OpenStudio already includes. Name the uploaded font differently.',
  ]);
  await drop(studio, [new File([new Uint8Array(bytes)], 'HeraldSans-SemiBoldItalic.woff2')]);
  const row = studio.getByRole('group', { name: 'HeraldSans-SemiBoldItalic.woff2', exact: true });
  const family = row.getByRole('textbox', {
    name: 'Family for HeraldSans-SemiBoldItalic.woff2',
    exact: true,
  });
  await expect.element(family).toHaveValue('Herald Sans');
  await expect
    .poll(async () =>
      (
        await select(row, 'Weight for HeraldSans-SemiBoldItalic.woff2').findElement()
      ).textContent?.trim(),
    )
    .toBe('600');
  await expect
    .poll(async () =>
      (
        await select(row, 'Style for HeraldSans-SemiBoldItalic.woff2').findElement()
      ).textContent?.trim(),
    )
    .toBe('Italic');
  for (const [value, error] of [
    [
      '',
      'Use 1 to 64 letters, numbers, spaces, underscores or hyphens, without leading or trailing spaces.',
    ],
    [
      'Herald;',
      'Use 1 to 64 letters, numbers, spaces, underscores or hyphens, without leading or trailing spaces.',
    ],
    ['Inter', '“Inter” is a font OpenStudio already includes. Name the uploaded font differently.'],
  ]) {
    await family.fill(value);
    await expect
      .poll(async () => (await row.getByRole('alert').findElement()).textContent)
      .toBe(error);
    await expect
      .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
      .toBeDisabled();
  }
  await family.fill('Interstate Sans');
  await expect.element(row.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeEnabled();
});

test('Discard cancels a held upload and the next upload still saves normally', async () => {
  const studio = await editor();
  const themes = await store();
  const bytes = await woff2Bytes();
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const { holdThemeAssets } = await import('../test/theme-editor');
  const release = await holdThemeAssets();
  await studio.getByRole('textbox', { name: 'Name', exact: true }).fill('Discard this');
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'Cancelled-Regular.woff2')]);
  await expect.element(studio.getByText('Uploading fonts', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Herald');
  await release();
  await expect
    .poll(async () => {
      const asset = await themes.getAsset(assetId);
      return asset ? new Uint8Array(await asset.arrayBuffer()) : null;
    })
    .toEqual(bytes);
  await expect
    .element(studio.getByText('Uploading fonts', { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .poll(async () =>
      (await studio.getByRole('group', { name: /\.woff2$/ }).elements()).map((row) =>
        row.getAttribute('aria-label'),
      ),
    )
    .toEqual([]);
  await expectStoredTheme(themes, herald, 1);
  await expectNotices(studio, []);
  await drop(studio, [new File([new Uint8Array(bytes)], 'AfterCancel-Regular.woff2')]);
  await expect
    .element(studio.getByRole('group', { name: 'AfterCancel-Regular.woff2', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expectNotices(studio, []);
  await expectStoredTheme(
    themes,
    { ...herald, fonts: [{ family: 'After Cancel', weight: '400', style: 'normal', assetId }] },
    2,
  );
});
