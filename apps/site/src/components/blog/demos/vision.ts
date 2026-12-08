/**
 * Color-vision simulation for a blog figure: the chart's drawn palette run
 * through OpenChart's own `simulateColorBlindness`, the function the theme
 * editor's palette flags are built on (`checkPaletteDistinguishability`), so
 * the page and the editor agree about which colors are too close.
 */
import {
  adaptTheme,
  type ColorBlindnessType,
  resolveTheme,
  simulateColorBlindness,
  type TokenValue,
} from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../../../lib/studio-demo';

/** The radiogroup's accessible name. */
export const VISION_GROUP_LABEL = 'Color vision';

/** The options, in the order the control lists them; Typical is the chart as drawn. */
export const VISION_OPTIONS: readonly { label: string; type: ColorBlindnessType | null }[] = [
  { label: 'Typical', type: null },
  { label: 'Protanopia', type: 'protanopia' },
  { label: 'Deuteranopia', type: 'deuteranopia' },
  { label: 'Tritanopia', type: 'tritanopia' },
];

/**
 * `spec` with its categorical palettes (stroke and fill) replaced by how `type`
 * sees them, as light and dark pairs so a dark page shows the simulation of its
 * own dark palette. Colors the palette does not own (a highlight set on one
 * mark) are left as authored; `type` null returns `spec` itself.
 */
export function simulatedSpec(spec: SupportedSpec, type: ColorBlindnessType | null): SupportedSpec {
  if (type === null) return spec;
  const light = resolveTheme(spec.theme);
  const dark = adaptTheme(light);
  const pair = (mode: 'categorical' | 'categoricalFill'): TokenValue[] =>
    light.colors[mode].map((color, index) => ({
      light: simulateColorBlindness(color, type),
      dark: simulateColorBlindness(dark.colors[mode][index] ?? color, type),
    }));
  const colors =
    typeof spec.theme?.colors === 'object' && !Array.isArray(spec.theme.colors)
      ? spec.theme.colors
      : {};
  return {
    ...spec,
    theme: {
      ...spec.theme,
      colors: {
        ...colors,
        categorical: pair('categorical'),
        categoricalFill: pair('categoricalFill'),
      },
    },
  } as SupportedSpec;
}
