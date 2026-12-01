import { expect, test } from 'vitest';
import { select } from '../test/data-step';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { ttfBytes, woff2Bytes } from '../test/fonts';
import { openTheme } from '../themes/theme-library';
import { drop, editor, store } from './test-support';

test('font uploads require attestation and refuse a disguised TTF', async () => {
  const studio = await editor();
  const invalid = new File([new Uint8Array(ttfBytes())], 'HeraldSans-Bold.otf');
  await drop(studio, [invalid]);
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Tick “I may embed this font in published charts” to upload fonts.');
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [invalid]);
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'HeraldSans-Bold.otf: This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.',
    );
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
          .filter((face) => face.family === 'IBM Plex Mono')
          .map((face) => face.status),
      RENDERED_DOWNLOAD,
    )
    .toEqual(['loaded']);
  await select(studio, 'Font').click();
  await studio.getByRole('option', { name: 'IBM Plex Mono', exact: true }).click();
  const title = studio
    .getByRole('region', { name: 'Line preview', exact: true })
    .getByText('Amazon pulls away from its peers', { exact: true });
  await expect
    .poll(async () => getComputedStyle(await title.findElement()).fontFamily, RENDERED_DOWNLOAD)
    .toMatch(/^"?IBM Plex Mono/);
  await studio.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect
    .element(studio.getByText('Unsaved changes', { exact: true }))
    .not.toBeInTheDocument();
  const opened = await openTheme(await store(), 'herald');
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  const assetId = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  expect(opened.kind === 'stored' ? opened.theme.fonts : opened).toEqual([
    { family: 'IBM Plex Mono', weight: '400', style: 'normal', assetId },
  ]);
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
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'A theme can hold up to four font files. Remove a font before uploading another.',
    );
});

test('font family validation refuses bundled and unsafe names and filename words prefill the face', async () => {
  const studio = await editor();
  const bytes = await woff2Bytes();
  await studio.getByText('I may embed this font in published charts', { exact: true }).click();
  await drop(studio, [new File([new Uint8Array(bytes)], 'Inter-Regular.woff2')]);
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      '“Inter” is a font OpenStudio already includes. Name the uploaded font differently.',
    );
  await drop(studio, [new File([new Uint8Array(bytes)], 'HeraldSans-SemiBoldItalic.woff2')]);
  const row = studio.getByRole('group', { name: 'HeraldSans-SemiBoldItalic.woff2', exact: true });
  const family = row.getByRole('textbox', {
    name: 'Family for HeraldSans-SemiBoldItalic.woff2',
    exact: true,
  });
  await expect.element(family).toHaveValue('Herald Sans');
  await expect
    .element(select(row, 'Weight for HeraldSans-SemiBoldItalic.woff2'))
    .toHaveTextContent('600');
  await expect
    .element(select(row, 'Style for HeraldSans-SemiBoldItalic.woff2'))
    .toHaveTextContent('Italic');
  for (const value of ['', ' Herald', 'Herald;', 'Inter']) {
    await family.fill(value);
    await expect.element(row.getByRole('alert')).toBeVisible();
    await expect
      .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
      .toBeDisabled();
  }
  await family.fill('Herald Sans');
  await expect.element(row.getByRole('alert')).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Save theme', exact: true }))
    .toBeEnabled();
});
