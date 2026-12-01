import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  checkWoff2,
  decodeFontData,
  encodeFontData,
  FontFileError,
  MAX_FONT_BYTES,
  themeFamilies,
} from './files';
import { ThemeFormatError } from './parse';

const real = new Uint8Array(
  readFileSync(
    new URL('../../../../apps/web/src/assets/fonts/IBMPlexMono-Regular.woff2', import.meta.url),
  ),
);
const notWoff = 'This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.';
function patched(size: number, tables = 1) {
  const bytes = new Uint8Array(size);
  bytes.set(real.subarray(0, Math.min(size, real.length)));
  const view = new DataView(bytes.buffer);
  view.setUint32(8, size);
  view.setUint16(12, tables);
  return bytes;
}
it('accepts a real WOFF2 and the inclusive 2 MB size boundary', () => {
  expect(checkWoff2(real)).toBeUndefined();
  expect(checkWoff2(patched(MAX_FONT_BYTES))).toBeUndefined();
  expect(checkWoff2(patched(48, 64))).toBeUndefined();
});
it.each([
  'ttf',
  'woff',
  'length',
  'zero tables',
  '65 tables',
  'short',
])('refuses %s with the WOFF2 refusal', (kind) => {
  const bytes = new Uint8Array(real);
  const view = new DataView(bytes.buffer);
  if (kind === 'ttf') bytes.set([0, 1, 0, 0]);
  if (kind === 'woff') bytes.set([119, 79, 70, 70]);
  if (kind === 'length') view.setUint32(8, bytes.length + 1);
  if (kind === 'zero tables') view.setUint16(12, 0);
  if (kind === '65 tables') view.setUint16(12, 65);
  expect(() => checkWoff2(kind === 'short' ? bytes.subarray(0, 47) : bytes)).toThrowError(
    new FontFileError('not-woff2', notWoff),
  );
  try {
    checkWoff2(kind === 'short' ? bytes.subarray(0, 47) : bytes);
  } catch (error) {
    expect(error).toMatchObject({ reason: 'not-woff2' });
  }
});
it('refuses one byte above 2 MB with its size sentence', () => {
  expect(() => checkWoff2(patched(MAX_FONT_BYTES + 1))).toThrowError(
    new FontFileError('too-large', 'This font is over 2 MB. Choose a file of 2 MB or less.'),
  );
  try {
    checkWoff2(patched(MAX_FONT_BYTES + 1));
  } catch (error) {
    expect(error).toMatchObject({ reason: 'too-large' });
  }
});
it('encodes real bytes and decodes them without changes', () => {
  const data = encodeFontData(real);
  expect(data).toBe(Buffer.from(real).toString('base64'));
  expect(decodeFontData(data, 1)).toEqual(real);
});
it.each([
  'not base64!',
  'AAAA=',
  'AA=A',
  'AB==',
])('refuses invalid base64 %s at its font field', (data) => {
  expect(() => decodeFontData(data, 1)).toThrowError(
    new ThemeFormatError('The theme\'s "fonts.1.data" field must be base64 WOFF2 data.'),
  );
});
it('refuses base64 that is not WOFF2 and oversized embedded data at their font field', () => {
  expect(() => decodeFontData('AAEAAA==', 1)).toThrowError(
    new ThemeFormatError('The theme\'s "fonts.1.data" field is not a WOFF2 font.'),
  );
  expect(() => decodeFontData(encodeFontData(patched(MAX_FONT_BYTES + 1)), 1)).toThrowError(
    ThemeFormatError,
  );
});
it('reads the first text family of each stack, removes quotes and generics, dedupes and ignores mono', () => {
  expect(
    themeFamilies({
      fonts: { family: '"Herald Sans", Inter, sans-serif', mono: 'Unbundled Mono' },
      chrome: {
        title: { fontFamily: 'Georgia, serif' },
        subtitle: { fontFamily: "'Herald Sans', serif" },
        source: { fontFamily: 'sans-serif' },
      },
    }),
  ).toEqual(['Herald Sans', 'Georgia']);
  expect(themeFamilies({ fonts: { family: 'sans-serif', mono: 'Mono' } })).toEqual([]);
  expect(themeFamilies(undefined)).toEqual([]);
});

it('keeps a comma inside a quoted first family and dedupes CSS family names without case', () => {
  expect(
    themeFamilies({
      fonts: { family: '"Herald, Sans", Inter, sans-serif' },
      chrome: {
        title: { fontFamily: "'Herald, Sans', serif" },
        subtitle: { fontFamily: 'HERALD, sans-serif' },
        source: { fontFamily: 'Herald, serif' },
      },
    }),
  ).toEqual(['Herald, Sans', 'HERALD']);
});
