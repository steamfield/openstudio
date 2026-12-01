import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { ImportRefusedError } from '../errors';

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
export function checkWoff2(_bytes: Uint8Array): void {
  throw new Error('Not implemented: checkWoff2');
}
/** Base64 of the bytes, as a theme file's fonts[].data. */
export function encodeFontData(_bytes: Uint8Array): string {
  throw new Error('Not implemented: encodeFontData');
}
/** Decodes fonts[index].data and runs checkWoff2. @throws {ThemeFormatError} naming `fonts.<index>.data`. */
export function decodeFontData(_data: string, _index: number): Uint8Array {
  throw new Error('Not implemented: decodeFontData');
}
/** First family of each chart text stack: fonts.family and chrome.*.fontFamily. Not fonts.mono (built-ins name an unbundled JetBrains Mono). Generic keywords removed, quotes stripped, deduped. */
export function themeFamilies(_config: ThemeConfig | undefined): string[] {
  throw new Error('Not implemented: themeFamilies');
}
