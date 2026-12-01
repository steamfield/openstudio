import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { ImportRefusedError } from '../errors';
import { ThemeFormatError } from './parse';

/** Largest font file a theme takes (2 MB). */
export const MAX_FONT_BYTES = 2 * 1024 * 1024;
/** Most font files one theme holds. */
export const MAX_THEME_FONTS = 4;
/** An uploaded font that cannot be used. The message is the inline sentence. */
export class FontFileError extends ImportRefusedError {
  readonly reason: 'not-woff2' | 'too-large';
  constructor(reason: 'not-woff2' | 'too-large', message: string) {
    super(message);
    this.reason = reason;
  }
}
/** Signature `wOF2`, header length (offset 8, u32 BE) equal to byteLength, numTables (offset 12, u16 BE) 1..64, size <= MAX_FONT_BYTES. @throws {FontFileError} */
export function checkWoff2(bytes: Uint8Array): void {
  if (bytes.byteLength > MAX_FONT_BYTES)
    throw new FontFileError('too-large', 'This font is over 2 MB. Choose a file of 2 MB or less.');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.byteLength < 48 ||
    header.getUint32(0) !== 0x774f4632 ||
    header.getUint32(8) !== bytes.byteLength ||
    header.getUint16(12) < 1 ||
    header.getUint16(12) > 64
  )
    throw new FontFileError(
      'not-woff2',
      'This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.',
    );
}
/** Base64 of the bytes, as a theme file's fonts[].data. */
export function encodeFontData(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 32768)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return btoa(binary);
}
/** Decodes fonts[index].data and runs checkWoff2. @throws {ThemeFormatError} naming `fonts.<index>.data`. */
export function decodeFontData(data: string, index: number): Uint8Array {
  const path = `The theme's "fonts.${index}.data" field`;
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data))
    throw new ThemeFormatError(`${path} must be base64 WOFF2 data.`);
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  if (encodeFontData(bytes) !== data)
    throw new ThemeFormatError(`${path} must be base64 WOFF2 data.`);
  try {
    checkWoff2(bytes);
  } catch (cause) {
    if (!(cause instanceof FontFileError)) throw cause;
    throw new ThemeFormatError(
      cause.reason === 'too-large'
        ? `${path} must hold a font of 2 MB or less.`
        : `${path} is not a WOFF2 font.`,
      { cause },
    );
  }
  return bytes;
}
const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

/** First family of each chart text stack: fonts.family and chrome.*.fontFamily. Not fonts.mono (built-ins name an unbundled JetBrains Mono). Generic keywords removed, quotes stripped, deduped. */
export function themeFamilies(config: ThemeConfig | undefined): string[] {
  const stacks = [
    config?.fonts?.family,
    ...Object.values(config?.chrome ?? {}).map((text) => text?.fontFamily),
  ];
  const seen = new Set<string>();
  return stacks.flatMap((stack) => {
    if (typeof stack !== 'string') return [];
    const match = /^\s*(?:"([^"]*)"|'([^']*)'|([^,]*))/.exec(stack);
    const family = (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').trim();
    const key = family.toLowerCase();
    if (!family || GENERIC_FAMILIES.has(key) || seen.has(key)) return [];
    seen.add(key);
    return [family];
  });
}
