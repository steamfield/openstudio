import {
  adaptTheme,
  checkPaletteDistinguishability,
  contrastRatio,
  isOpaqueColor,
  resolveTheme,
  type ThemeConfig,
} from '@opendata-ai/openchart-core';

export type PaletteFlag =
  | { kind: 'similar'; index: number; partner: number; mode?: 'light' | 'dark' }
  | { kind: 'contrast'; index: number; ratio: number; mode?: 'light' | 'dark' };

/** Check the resolved categorical palette against its light and authored dark background. */
export function paletteFlags(colors: ThemeConfig['colors']): PaletteFlag[] {
  const resolved = resolveTheme({ colors });
  const adapted = adaptTheme(resolved);
  const hasDark =
    adapted.colors.background !== resolved.colors.background ||
    adapted.colors.categorical.some((color, index) => color !== resolved.colors.categorical[index]);
  const modes = hasDark ? (['light', 'dark'] as const) : (['light'] as const);
  const flags: PaletteFlag[] = [];
  for (const mode of modes) {
    const { categorical: palette, background } = mode === 'dark' ? adapted.colors : resolved.colors;
    const modeFlags: PaletteFlag[] = [];
    for (let index = 0; index < palette.length; index++) {
      const color = palette[index];
      if (!checkPaletteDistinguishability([color], 'protanopia')) continue;
      for (let partner = index + 1; partner < palette.length; partner++) {
        if (!checkPaletteDistinguishability([palette[partner]], 'protanopia')) continue;
        const pair = [color, palette[partner]];
        if (
          !checkPaletteDistinguishability(pair, 'protanopia') ||
          !checkPaletteDistinguishability(pair, 'deuteranopia')
        ) {
          modeFlags.push(
            { kind: 'similar', index, partner, mode },
            { kind: 'similar', index: partner, partner: index, mode },
          );
        }
      }
      if (isOpaqueColor(color) && isOpaqueColor(background)) {
        const ratio = contrastRatio(color, background);
        if (ratio < 3)
          modeFlags.push({ kind: 'contrast', index, ratio: Math.floor(ratio * 10) / 10, mode });
      }
    }
    for (const flag of modeFlags) {
      const match = flags.find(
        (other) =>
          other.index === flag.index &&
          other.kind === flag.kind &&
          (other.kind === 'similar' && flag.kind === 'similar'
            ? other.partner === flag.partner
            : other.kind === 'contrast' && flag.kind === 'contrast'),
      );
      if (match) {
        match.mode = undefined;
        if (match.kind === 'contrast' && flag.kind === 'contrast')
          match.ratio = Math.min(match.ratio, flag.ratio);
      } else flags.push({ ...flag, mode: hasDark ? mode : undefined });
    }
  }
  return flags;
}
