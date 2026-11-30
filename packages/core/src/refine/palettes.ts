/** Named palettes available in Refine. */
import { type ChartSpec, resolveSchemeName, resolveTheme } from '@opendata-ai/openchart-core';
/** Palette choices supplied by the color lane. @throws Never. */
export const PALETTES: readonly { scheme: string | null; name: string }[] = [
  { scheme: null, name: 'Theme' },
  { scheme: 'blue', name: 'Blues' },
  { scheme: 'green', name: 'Greens' },
  { scheme: 'orange', name: 'Oranges' },
  { scheme: 'purple', name: 'Purples' },
  { scheme: 'teal', name: 'Teals' },
  { scheme: 'redBlue', name: 'Red to blue' },
  { scheme: 'brownTeal', name: 'Brown to teal' },
];
/** Names an authored palette, retaining unknown names. @throws Never. */
export function paletteName(scheme: string | null): string {
  return PALETTES.find((palette) => palette.scheme === scheme)?.name ?? scheme ?? 'Theme';
}
/** Resolves palette swatches. @throws Error When the authored scheme is unknown. */
export function paletteSwatches(chart: ChartSpec, scheme: string | null): string[] {
  if (scheme === null) return resolveTheme(chart.theme).colors.categorical;
  const colors = resolveSchemeName(scheme);
  if (!colors) throw new Error(`There is no palette named “${scheme}”.`);
  return colors;
}
