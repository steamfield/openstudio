/** Shared helpers for the theme font choice browser tests: bundled font options, row and face lookups and the upload helper. */

import { expect } from 'vitest';
import { select, type Studio } from '../test/data-step';
import { woff2Bytes } from '../test/fonts';
import { drop, editor } from '../test/theme-editor';

export const invalidFamily =
  'Use 1 to 64 letters, numbers, spaces, underscores or hyphens, without leading or trailing spaces.';

export const familyStack = '"Herald Mono", "Inter Variable", Inter, sans-serif';

/** Every bundled font option's text: its name, then its kind. */
export const BUNDLED_OPTIONS = [
  'InterSans',
  'Schibsted Grotesk VariableSans',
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

/** The title has an independent family. Check a body label for Font changes. */
export function bodyLabel(studio: Studio) {
  return studio
    .getByRole('region', { name: 'Bar preview', exact: true })
    .getByRole('img')
    .getByText('India', { exact: true });
}

export function row(studio: Awaited<ReturnType<typeof editor>>, index = 1) {
  return studio.getByRole('group', { name: `Uploaded font ${index}`, exact: true });
}

export function faces(family = 'Herald Mono') {
  return Array.from(document.fonts)
    .filter((face) => face.family === family)
    .map((face) => ({
      family: face.family,
      weight: face.weight,
      style: face.style,
      status: face.status,
    }));
}

export async function upload() {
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

export async function chooseFont(studio: Awaited<ReturnType<typeof editor>>, name = 'Herald Mono') {
  await select(studio, 'Font').click();
  await studio.getByRole('option', { name, exact: true }).click();
}
