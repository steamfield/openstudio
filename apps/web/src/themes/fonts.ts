import type { ThemeAssetFont } from './theme-library';
export const BUNDLED_CHART_FAMILIES: readonly string[] = [
  'Inter Variable',
  'Inter',
  'Source Serif 4',
];
export interface FontRegistration {
  release(): void;
}
/** Adds a FontFace per font to document.fonts (ref-counted by family, weight, style and bytes) and awaits load. A failed face logs one console.warn naming the family and is removed. Never rejects. */
export async function registerFonts(_fonts: readonly ThemeAssetFont[]): Promise<FontRegistration> {
  throw new Error('Not implemented: registerFonts');
}
